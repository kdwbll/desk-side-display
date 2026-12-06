'use strict';

window.deskWidgetControls = (() => {
  const { node } = deskWidgets;
  const volumeIcon = new URL('./icons/volume.png', document.currentScript.src).href;

  function slider(kind, execute, applicationName) {
    const volume = kind !== 'seek';
    const microphone = kind === 'microphone';
    const channelName = applicationName ?? (microphone ? '麦克风' : '系统音量');
    const element = node('div', 'widget-control');
    const header = node('div', 'widget-control-header');
    const output = node('span', 'widget-control-reading');
    const cover = volume ? null : deskWidgets.artwork();
    const title = cover ? node('span', 'widget-seek-title') : null;
    const row = node('div', 'widget-control-row');
    const input = node('input', 'widget-control-slider');
    const mute = volume ? node('button', 'widget-control-mute') : null;
    input.type = 'range';
    input.min = 0;
    input.max = volume ? 100 : 1;
    input.setAttribute('aria-label', volume ? (applicationName ? applicationName + ' 音量' : channelName) : '播放进度');
    if (cover) {
      const details = node('div', 'widget-seek-details');
      details.append(title, output);
      header.className = 'widget-seek-track';
      header.append(cover.element, details);
    } else {
      if (applicationName) header.append(node('span', 'widget-control-app-name', applicationName));
      header.append(output);
    }
    element.append(header, row);
    if (mute) {
      mute.type = 'button';
      mute.setAttribute('aria-label', microphone || applicationName ? channelName + ' 静音' : '静音');
      if (microphone) {
        const icon = node('span', 'widget-control-microphone');
        icon.setAttribute('aria-hidden', 'true');
        mute.append(icon);
      } else {
        const icon = node('img');
        icon.alt = '';
        icon.src = volumeIcon;
        mute.append(icon);
      }
      row.append(mute);
    }
    row.append(input);
    let model;
    let dragging;
    let pending = false;
    let refreshUntil = 0;

    function mmss(milliseconds) {
      const seconds = Math.floor(milliseconds / 1000);
      return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }

    function paint(value, max, durationKnown = true) {
      input.style.setProperty('--widget-progress', (value / max) * 100 + '%');
      const text = volume ? Math.round(value) + '%' : durationKnown ? mmss(value) + ' / ' + mmss(max) : '—';
      output.textContent = text;
      input.setAttribute('aria-valuetext', text);
    }

    function canControl(current = model) {
      return Boolean(execute && current?.enabled);
    }

    function sync() {
      if (!model) return;
      const { value, max, muted } = model;
      input.disabled = !canControl() || !Number.isFinite(value);
      if (mute) {
        mute.disabled = !canControl() || typeof muted !== 'boolean' || pending;
        mute.setAttribute('aria-pressed', String(Boolean(muted)));
      }
      if (dragging || pending || performance.now() < refreshUntil) return;
      input.max = max;
      input.value = Number.isFinite(value) && model.durationKnown !== false ? Math.min(max, Math.max(0, Math.round(value))) : 0;
      paint(input.valueAsNumber, max, model.durationKnown);
      if (!Number.isFinite(value) || (!volume && !model.durationKnown)) {
        output.textContent = !volume && Number.isFinite(value) ? mmss(value) : '—';
        input.setAttribute('aria-valuetext', output.textContent);
      }
    }

    async function send(parameters) {
      if (pending) return;
      pending = true;
      try {
        if (await execute(parameters)) refreshUntil = performance.now() + 500;
      } finally {
        pending = false;
        sync();
      }
    }

    input.addEventListener('pointerdown', () => { dragging = model; });
    input.addEventListener('pointerup', () => {
      // Native change can arrive after pointerup.
      setTimeout(() => { dragging = undefined; sync(); }, 0);
    });
    input.addEventListener('pointercancel', () => { dragging = undefined; sync(); });
    input.addEventListener('input', () => paint(input.valueAsNumber, Number(input.max)));
    input.addEventListener('change', () => {
      const current = dragging ?? model;
      dragging = undefined;
      if (!canControl(current) || !canControl() || current.itemId !== model.itemId) return sync();
      const value = input.valueAsNumber;
      if (volume) void send({ percent: value });
      else void send({ positionMs: value, itemId: current.itemId });
    });
    mute?.addEventListener('click', () => {
      if (canControl() && typeof model.muted === 'boolean') void send({ muted: !model.muted });
    });
    return { element, update({ data, state, application }) {
      const media = state?.media;
      if (cover) {
        const name = media?.title || '未播放';
        if (title.textContent !== name) title.textContent = name;
        cover.element.classList.toggle('widget-video-cover', Boolean(media?.isVideo));
        cover.update(media?.cover);
      }
      const channel = microphone ? 'microphone' : 'volume';
      const next = volume
        ? { value: application?.percent ?? data?.[channel + '.percent'],
            muted: application?.muted ?? data?.[channel + '.muted'], max: 100, enabled: true }
        : { value: media?.positionMs, max: Math.max(1, Math.floor(media?.durationMs ?? 0)),
            durationKnown: media?.durationMs > 0, itemId: media?.id, enabled: media?.canSeek && media?.id };
      if (model?.itemId !== next.itemId) refreshUntil = 0;
      model = next;
      sync();
    } };
  }

  function mixer(execute) {
    const element = node('div', 'widget-mixer');
    const list = node('ul', 'widget-mixer-list');
    const empty = node('span', 'widget-mixer-empty', '暂无应用音频');
    element.append(list, empty);
    const controls = new Map();
    let shown;
    return { element, update(data) {
      const applications = Array.isArray(data?.['audio.mixer']) ? data['audio.mixer'] : [];
      const ids = applications.map(app => app.id).join(',');
      if (ids !== shown) {
        const keep = new Set(applications.map(app => app.id));
        for (const [id, row] of controls) {
          if (keep.has(id)) continue;
          row.item.remove();
          controls.delete(id);
        }
        const scroll = list.scrollTop;
        applications.forEach((app, index) => {
          if (!controls.has(app.id)) {
            const control = slider('application', execute && (parameters => execute({ ...parameters, appId: app.id })), app.name);
            const item = node('li', 'widget-mixer-channel');
            item.append(control.element);
            controls.set(app.id, { item, control });
          }
          const { item } = controls.get(app.id);
          if (list.children[index] !== item) list.insertBefore(item, list.children[index] ?? null);
        });
        list.scrollTop = scroll;
        shown = ids;
      }
      for (const application of applications) controls.get(application.id).control.update({ application });
      list.hidden = applications.length === 0;
      empty.hidden = applications.length > 0;
    } };
  }

  function trend() {
    const element = node('canvas', 'widget-trend-chart');
    element.width = 360;
    element.height = 100;
    element.setAttribute('aria-hidden', 'true');
    const drawing = element.getContext('2d');
    let last;
    return { element, update(history, source, fraction) {
      if (!drawing || history === last) return;
      last = history;
      const { width, height } = element;
      drawing.clearRect(0, 0, width, height);
      if (!history?.length) return;
      drawing.strokeStyle = getComputedStyle(element).color;
      drawing.fillStyle = drawing.strokeStyle;
      drawing.lineWidth = 2.5;
      drawing.lineJoin = drawing.lineCap = 'round';
      drawing.beginPath();
      const newest = history.at(-1).at;
      const windowMs = Math.min(120_000, Math.max(15_000, newest - history[0].at));
      let previous;
      let point;
      for (const sample of history) {
        const value = sample.values?.[source];
        if (!Number.isFinite(value) || newest - sample.at > 120_000) {
          previous = undefined;
          point = undefined;
          continue;
        }
        const x = 3 + (1 - (newest - sample.at) / windowMs) * (width - 6);
        const y = 3 + (1 - fraction(value)) * (height - 6);
        if (previous == null || sample.at - previous > 6500) drawing.moveTo(x, y);
        else drawing.lineTo(x, y);
        previous = sample.at;
        point = [x, y];
      }
      drawing.stroke();
      if (point) {
        drawing.beginPath();
        drawing.arc(...point, 3, 0, Math.PI * 2);
        drawing.fill();
      }
    } };
  }

  return { slider, mixer, trend };
})();
