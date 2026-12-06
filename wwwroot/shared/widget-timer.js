'use strict';

window.deskTimer = (() => {
  const { node } = deskWidgets;
  const memory = new Map();

  function make(seconds = 300, key) {
    const duration = seconds * 1000;
    const storageKey = key && 'desk-side-display:timer:' + key;
    let state = { duration, remaining: duration, end: null };
    if (key) {
      let saved = memory.get(key);
      try { saved = JSON.parse(localStorage.getItem(storageKey)) ?? saved; }
      catch { /* Keep timer state in memory if storage is disabled. */ }
      if (saved?.duration === duration && Number.isFinite(saved.remaining) &&
          saved.remaining >= 0 && saved.remaining <= duration &&
          (saved.end === null || Number.isFinite(saved.end))) state = saved;
    }

    const element = node('div', 'widget-timer');
    const time = node('time');
    const controls = node('div', 'widget-timer-controls');
    const toggle = node('button', 'widget-timer-button');
    const reset = node('button', 'widget-timer-button', '↻');
    reset.setAttribute('aria-label', '重置');
    toggle.type = reset.type = 'button';
    controls.append(toggle, reset);
    element.append(time, controls);
    toggle.disabled = reset.disabled = !key;
    const left = now => state.end === null ? state.remaining : Math.min(duration, Math.max(0, state.end - now));

    function save(remaining, end) {
      state = { duration, remaining, end };
      if (key) {
        memory.set(key, state);
        try { localStorage.setItem(storageKey, JSON.stringify(state)); }
        catch { /* The active view can still use the timer. */ }
      }
    }

    function update(now = Date.now()) {
      const remaining = left(Number(now));
      if (remaining === 0 && state.end !== null) save(0, null);
      const count = Math.ceil(remaining / 1000);
      const pad = n => String(n).padStart(2, '0');
      const minutes = Math.floor(count / 60);
      const text = (minutes >= 60 ? Math.floor(minutes / 60) + ':' + pad(minutes % 60) : pad(minutes)) + ':' + pad(count % 60);
      const label = state.end === null ? '开始' : '暂停';
      if (time.textContent !== text) {
        time.textContent = text;
        time.dateTime = 'PT' + count + 'S';
      }
      if (toggle.getAttribute('aria-label') !== label) {
        toggle.setAttribute('aria-label', label);
        toggle.textContent = state.end === null ? '▷' : 'Ⅱ';
      }
    }

    toggle.addEventListener('click', () => {
      const now = Date.now();
      const remaining = left(now);
      if (state.end === null || remaining === 0) {
        const next = remaining || duration;
        save(next, now + next);
      } else save(remaining, null);
      update(now);
    });
    reset.addEventListener('click', () => {
      save(duration, null);
      update();
    });
    update();
    return { element, update };
  }

  return { make };
})();
