'use strict';

window.deskWidgetControls = (() => {
  const { node } = deskWidgets;
  const volumeIcon = new URL('./icons/volume.png', document.currentScript.src).href;

  function slider(kind, execute) {
    const volume = kind === 'volume';
    const element = node('div', 'widget-control');
    const output = node('span', 'widget-control-reading');
    const row = node('div', 'widget-control-row');
    const input = node('input', 'widget-control-slider');
    const mute = volume ? node('button', 'widget-control-mute') : null;
    input.type = 'range';
    input.min = 0;
    input.max = volume ? 100 : 1;
    input.setAttribute('aria-label', volume ? '系统音量' : '播放进度');
    element.append(output, row);
    if (mute) {
      mute.type = 'button';
      mute.setAttribute('aria-label', '静音');
      const icon = node('img');
      icon.alt = '';
      icon.src = volumeIcon;
      mute.append(icon);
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

    function paint(value, max) {
      input.style.setProperty('--widget-progress', (value / max) * 100 + '%');
      const text = volume ? Math.round(value) + '%' : mmss(value) + ' / ' + mmss(max);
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
      input.value = Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0;
      paint(input.valueAsNumber, max);
      if (!Number.isFinite(value)) output.textContent = '—';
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
      if (!canControl(current) || !canControl() || current.songId !== model.songId ||
          current.source !== model.source) return sync();
      const value = input.valueAsNumber;
      if (volume) void send({ percent: value });
      else void send({ positionMs: value, songId: current.songId, source: current.source });
    });
    mute?.addEventListener('click', () => {
      if (canControl() && typeof model.muted === 'boolean') void send({ muted: !model.muted });
    });
    return { element, update({ data, state }) {
      const next = volume
        ? { value: data?.['volume.percent'], muted: data?.['volume.muted'], max: 100, enabled: true }
        : { value: state?.positionMs, max: Math.max(1, Math.floor(state?.durationMs ?? 0)),
            songId: state?.song?.id, source: state?.musicSource,
            enabled: state?.playback?.canSeek && state?.song?.id && state?.musicSource };
      if (model?.songId !== next.songId || model?.source !== next.source) refreshUntil = 0;
      model = next;
      sync();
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

  return { slider, trend };
})();
