'use strict';

window.createFloatingPreview = (preview, editor) => {
  const { node } = deskWidgets;
  const anchor = node('div', 'preview-anchor');
  const panel = node('div', 'preview-window');
  const grip = node('div', 'preview-grip', '横屏预览');
  const screen = node('div', 'preview-screen');
  const handles = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].map(edge => {
    const handle = node('span', 'preview-edge preview-edge-' + edge);
    handle.dataset.resize = edge;
    handle.setAttribute('aria-hidden', 'true');
    return handle;
  });
  grip.tabIndex = 0;
  grip.setAttribute('aria-label', '浮动预览，方向键移动，Shift 加方向键缩放');
  screen.append(preview);
  panel.append(grip, screen, ...handles);
  anchor.append(panel);

  // The public demo grows its iframe to the height of the editor. Use the visible slice of that frame.
  const frame = document.documentElement.dataset.demo === 'control' ? window.frameElement : null;
  const gap = 12;
  let position;
  let geometry;
  let drag;
  let pending;
  let source;

  function setViewport(viewport) {
    const valid = viewport && Number.isFinite(viewport.width) && Number.isFinite(viewport.height) &&
      viewport.width >= viewport.height && viewport.height > 0;
    const next = valid ? viewport : source ?? { width: 880, height: 396 };
    if (next.width === source?.width && next.height === source.height) return;
    source = next;
    anchor.style.setProperty('--preview-aspect', source.width + ' / ' + source.height);
    anchor.style.setProperty('--preview-source-width', source.width + 'px');
    anchor.style.setProperty('--preview-source-height', source.height + 'px');
    schedule();
  }

  function viewport() {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    if (!frame) return { left: 0, top: 0, right: width, bottom: height };
    const rect = frame.getBoundingClientRect();
    const host = frame.ownerDocument.documentElement;
    return { left: Math.max(0, -rect.left), top: Math.max(0, -rect.top),
      right: Math.min(width, host.clientWidth - rect.left), bottom: Math.min(height, host.clientHeight - rect.top) };
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function paint(bounds, size) {
    const ratio = size.height / size.width;
    const chrome = grip.offsetHeight + 16 - 16 * ratio;
    const maxWidth = Math.min(bounds.right - bounds.left - 2 * gap, (bounds.bottom - bounds.top - 2 * gap - chrome) / ratio);
    if (maxWidth < 100) {
      anchor.classList.remove('preview-detached');
      geometry = undefined;
      return;
    }
    const minWidth = Math.min(220, maxWidth);
    const width = clamp(position?.width ?? Math.min(430, size.width), minWidth, maxWidth);
    const height = width * ratio + chrome;
    const x = clamp(position?.x ?? bounds.right - bounds.left - width - gap, gap, bounds.right - bounds.left - width - gap);
    const y = clamp(position?.y ?? gap, gap, bounds.bottom - bounds.top - height - gap);
    geometry = { x, y, width, ratio, minWidth, maxWidth };
    panel.style.left = bounds.left + x + 'px';
    panel.style.top = bounds.top + y + 'px';
    screen.style.setProperty('--preview-scale', (width - 16) / source.width);
    screen.style.setProperty('--preview-window-width', width - 16 + 'px');
    screen.style.setProperty('--preview-window-height', (width - 16) * ratio + 'px');
  }

  function refresh() {
    pending = undefined;
    const bounds = viewport();
    const rect = anchor.getBoundingClientRect();
    const section = editor.getBoundingClientRect();
    const visibleHeight = Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top);
    const detached = rect.height > 0 && rect.top < bounds.top && visibleHeight < rect.height / 2 &&
      section.bottom > bounds.top && section.top < bounds.bottom;
    anchor.classList.toggle('preview-detached', detached);
    if (detached) paint(bounds, rect);
    else {
      geometry = undefined;
      drag = undefined;
    }
    if (!anchor.classList.contains('preview-detached') && rect.width > 0)
      screen.style.setProperty('--preview-scale', rect.width / source.width);
  }

  function schedule() {
    pending ??= requestAnimationFrame(refresh);
  }

  function adjust(start, edge, dx, dy) {
    let { x, y, width } = start;
    if (edge) {
      const horizontal = edge.includes('e') ? dx : edge.includes('w') ? -dx : 0;
      const vertical = (edge.includes('s') ? dy : edge.includes('n') ? -dy : 0) / start.ratio;
      const delta = Math.abs(horizontal) >= Math.abs(vertical) ? horizontal : vertical;
      width = clamp(width + delta, start.minWidth, start.maxWidth);
      if (edge.includes('w')) x += start.width - width;
      if (edge.includes('n')) y += (start.width - width) * start.ratio;
    } else {
      x += dx;
      y += dy;
    }
    position = { x, y, width };
    paint(viewport(), anchor.getBoundingClientRect());
    if (geometry) position = geometry;
  }

  panel.addEventListener('pointerdown', event => {
    const edge = event.target.dataset.resize;
    if (!geometry || !event.isPrimary || event.button !== 0 || !edge && event.target !== grip) return;
    event.preventDefault();
    panel.setPointerCapture(event.pointerId);
    drag = { pointer: event.pointerId, start: geometry, edge, x: event.clientX, y: event.clientY };
  });
  panel.addEventListener('pointermove', event => {
    if (event.pointerId === drag?.pointer) adjust(drag.start, drag.edge, event.clientX - drag.x, event.clientY - drag.y);
  });
  panel.addEventListener('lostpointercapture', () => { drag = undefined; });
  grip.addEventListener('keydown', event => {
    const movement = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] }[event.key];
    if (!movement || !geometry) return;
    event.preventDefault();
    adjust(geometry, event.shiftKey ? 'se' : '', movement[0] * 16, movement[1] * 16);
  });

  const observer = new ResizeObserver(schedule);
  [anchor, editor, frame].filter(Boolean).forEach(element => observer.observe(element));
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  if (frame) {
    const host = frame.ownerDocument.defaultView;
    host.addEventListener('scroll', schedule, { passive: true });
    host.addEventListener('resize', schedule);
  }
  setViewport();
  return { anchor, setViewport };
};
