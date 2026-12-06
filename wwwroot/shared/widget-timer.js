'use strict';

window.deskTimer = (() => {
  const { node } = deskWidgets;
  const memory = new Map();

  function storage(key) {
    const id = 'desk-side-display:timer:' + key;
    return {
      read() {
        if (!key) return null;
        try { return JSON.parse(localStorage.getItem(id)) ?? memory.get(id); }
        catch { return memory.get(id); }
      },
      write(state) {
        if (!key) return;
        memory.set(id, state);
        try { localStorage.setItem(id, JSON.stringify(state)); }
        catch { /* The active view can still use the timer. */ }
      }
    };
  }

  function labelFor(active, toggle) {
    const label = active ? '暂停' : '开始';
    if (toggle.getAttribute('aria-label') === label) return;
    toggle.setAttribute('aria-label', label);
    toggle.textContent = active ? 'Ⅱ' : '▷';
  }

  function timeLabel(seconds) {
    const pad = n => String(n).padStart(2, '0');
    const minutes = Math.floor(seconds / 60);
    return (minutes >= 60 ? Math.floor(minutes / 60) + ':' + pad(minutes % 60) : pad(minutes)) + ':' + pad(seconds % 60);
  }

  function writeTime(time, seconds) {
    const text = timeLabel(seconds);
    if (time.textContent === text) return;
    time.textContent = text;
    time.dateTime = 'PT' + seconds + 'S';
  }

  function control(icon, label, enabled) {
    const button = node('button', 'widget-timer-button', icon);
    button.setAttribute('aria-label', label);
    button.type = 'button';
    button.disabled = !enabled;
    return button;
  }

  function face(key) {
    const element = node('div', 'widget-timer');
    const time = node('time');
    const controls = node('div', 'widget-timer-controls');
    const toggle = control('', '', key);
    const reset = control('↻', '重置', key);
    controls.append(toggle, reset);
    element.append(time, controls);
    return { element, time, controls, toggle, reset };
  }

  const timestamp = value => value === null || (Number.isFinite(value) && value > 0);

  function make(seconds = 300, key, choices = []) {
    const presets = choices ?? [];
    const allowed = new Set([seconds, ...presets].map(value => value * 1000));
    const duration = seconds * 1000;
    const store = storage(key);
    const saved = store.read();
    let state = { duration, remaining: duration, end: null };
    if (allowed.has(saved?.duration) && Number.isFinite(saved.remaining) &&
        saved.remaining >= 0 && saved.remaining <= saved.duration && timestamp(saved.end)) state = saved;

    const { element, time, toggle, reset } = face(key);
    const left = now => state.end === null ? state.remaining : Math.min(state.duration, Math.max(0, state.end - now));

    function save(remaining, end, length = state.duration) {
      state = { duration: length, remaining, end };
      store.write(state);
    }

    if (presets.length) {
      const buttons = node('div', 'widget-quick-presets');
      for (const value of presets) {
        const caption = value % 60 ? value + '秒' : value / 60 + '分';
        const preset = control(caption, '开始 ' + caption + '钟倒计时', key);
        preset.addEventListener('click', () => {
          const now = Date.now();
          const length = value * 1000;
          save(length, now + length, length);
          update(now);
        });
        buttons.append(preset);
      }
      element.append(buttons);
    }

    function update(now = Date.now()) {
      const remaining = left(Number(now));
      if (remaining === 0 && state.end !== null) save(0, null);
      writeTime(time, Math.ceil(remaining / 1000));
      labelFor(state.end !== null, toggle);
    }

    toggle.addEventListener('click', () => {
      const now = Date.now();
      const remaining = left(now);
      if (state.end === null || remaining === 0) {
        const next = remaining || state.duration;
        save(next, now + next);
      } else save(remaining, null);
      update(now);
    });
    reset.addEventListener('click', () => {
      save(state.duration, null);
      update();
    });
    update();
    return { element, update };
  }

  function stopwatch(key) {
    const store = storage(key && 'stopwatch:' + key);
    const initial = { elapsed: 0, startedAt: null, count: 0, lapAt: 0, laps: [] };
    const saved = store.read();
    let state = saved && Number.isFinite(saved.elapsed) && saved.elapsed >= 0 && timestamp(saved.startedAt) &&
      Number.isSafeInteger(saved.count) && saved.count >= 0 && Number.isFinite(saved.lapAt) && saved.lapAt >= 0 &&
      Array.isArray(saved.laps) && saved.laps.length <= 5 &&
      saved.count >= saved.laps.length && saved.laps.every(item => Number.isFinite(item) && item >= 0) ? saved : initial;
    const { element, time, controls, toggle, reset } = face(key);
    const lap = control('⚐', '记一圈', false);
    const laps = node('ol', 'widget-laps');
    laps.setAttribute('aria-label', '最近五圈用时');
    controls.insertBefore(lap, reset);
    element.append(laps);
    const elapsed = now => state.elapsed + (state.startedAt === null ? 0 : Math.max(0, now - state.startedAt));

    function renderLaps() {
      laps.hidden = !state.laps.length;
      laps.replaceChildren(...state.laps.map((milliseconds, i) => {
        const seconds = Math.floor(milliseconds / 1000);
        return node('li', '', '#' + (state.count - state.laps.length + i + 1) + ' · ' + timeLabel(seconds));
      }));
    }

    function update(now = Date.now()) {
      writeTime(time, Math.floor(elapsed(Number(now)) / 1000));
      labelFor(state.startedAt !== null, toggle);
      lap.disabled = !key || state.startedAt === null;
    }

    toggle.addEventListener('click', () => {
      const now = Date.now();
      state = { ...state, elapsed: elapsed(now), startedAt: state.startedAt === null ? now : null };
      store.write(state);
      update(now);
    });
    lap.addEventListener('click', () => {
      const at = elapsed(Date.now());
      state = { ...state, count: state.count + 1, lapAt: at,
        laps: [...state.laps, Math.max(0, at - state.lapAt)].slice(-5) };
      store.write(state);
      renderLaps();
    });
    reset.addEventListener('click', () => {
      state = initial;
      store.write(state);
      renderLaps();
      update();
    });
    renderLaps();
    update();
    return { element, update };
  }

  function pomodoro(options, key) {
    const durations = {
      work: (options.workSeconds ?? 1500) * 1000,
      rest: (options.restSeconds ?? 300) * 1000,
      long: (options.longRestSeconds ?? 900) * 1000
    };
    const every = options.longRestEvery ?? 4;
    const signature = JSON.stringify([durations.work, durations.rest, durations.long, every]);
    const store = storage(key && 'pomodoro:' + key);
    const initial = { signature, phase: 'work', completed: 0, remaining: durations.work, end: null };
    const saved = store.read();
    let state = saved?.signature === signature && Object.hasOwn(durations, saved.phase) &&
      Number.isSafeInteger(saved.completed) && saved.completed >= 0 && Number.isFinite(saved.remaining) &&
      saved.remaining > 0 && saved.remaining <= durations[saved.phase] && timestamp(saved.end) ? saved : initial;
    const { element, time, toggle, reset } = face(key);
    const phaseLabel = node('span', 'widget-focus-phase');
    phaseLabel.setAttribute('role', 'status');
    element.append(phaseLabel);
    const names = { work: '专注', rest: '短休息', long: '长休息' };
    const left = now => state.end === null ? state.remaining : Math.min(durations[state.phase], Math.max(0, state.end - now));

    function advance() {
      const completed = state.completed + (state.phase === 'work' ? 1 : 0);
      const phase = state.phase !== 'work' ? 'work' : every && completed % every === 0 ? 'long' : 'rest';
      state = { signature, phase, completed, remaining: durations[phase], end: null };
      store.write(state);
    }

    function update(now = Date.now()) {
      if (state.end !== null && left(Number(now)) === 0) advance();
      writeTime(time, Math.ceil(left(Number(now)) / 1000));
      labelFor(state.end !== null, toggle);
      const label = names[state.phase] + (state.completed ? ' · 已完成 ' + state.completed + ' 轮' : '');
      if (phaseLabel.textContent !== label) phaseLabel.textContent = label;
    }

    toggle.addEventListener('click', () => {
      const now = Date.now();
      // Resolve an expired phase before starting or pausing the current phase.
      if (state.end !== null && left(now) === 0) {
        update(now);
        return;
      }
      const remaining = left(now);
      state = { ...state, remaining, end: state.end === null ? now + remaining : null };
      store.write(state);
      update(now);
    });
    reset.addEventListener('click', () => {
      state = initial;
      store.write(state);
      update();
    });
    update();
    return { element, update };
  }

  return { make, stopwatch, pomodoro };
})();
