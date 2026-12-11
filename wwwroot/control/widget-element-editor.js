'use strict';

window.createWidgetElementEditor = (preview, changed) => {
  const { node } = deskWidgets;
  const outline = node('div', 'widget-element-outline');
  const badge = node('output', 'layout-dimensions widget-element-size');
  const guides = ['x', 'y'].map(axis => node('span', 'layout-guide layout-guide-' + axis));
  const axes = [{ position: 'x', size: 'width', edge: 'e', side: 'left' },
    { position: 'y', size: 'height', edge: 's', side: 'top' }];
  const handles = ['e', 's', 'se'].map(edge => {
    const handle = node('span', 'widget-element-handle widget-element-handle-' + edge);
    handle.dataset.edge = edge;
    return handle;
  });
  outline.append(badge, ...handles);
  outline.setAttribute('aria-hidden', 'true');
  let active;
  let drag;
  let pending;

  function findCard(widget) {
    const frame = preview.querySelector(`[data-widget-id="${CSS.escape(widget.id)}"]`);
    return frame?.matches('.widget') ? frame : frame?.querySelector('.widget');
  }

  function current() {
    const card = active && findCard(active.widget);
    return card && (active.parts.find(part => part.key === active.list.value) ?? null);
  }

  function canvasPixels(scope) {
    const scale = preview.getBoundingClientRect().width / preview.offsetWidth;
    const { width, height } = scope.getBoundingClientRect();
    return { x: width / scale, y: height / scale, width: width / scale, height: height / scale };
  }

  function setOutline(part) {
    if (!part || !part.target.getClientRects().length) { outline.hidden = true; return; }
    const card = findCard(active.widget);
    const widget = card.getBoundingClientRect();
    const point = part.target.getBoundingClientRect();
    if (!widget.width || !widget.height || !point.width || !point.height) { outline.hidden = true; return; }
    const canvas = preview.getBoundingClientRect();
    const properties = { left: point.left - canvas.left, top: point.top - canvas.top, width: point.width, height: point.height };
    for (const [key, value] of Object.entries(properties))
      outline.style[key] = value / (key === 'top' || key === 'height' ? canvas.height : canvas.width) * 100 + '%';
    const size = canvasPixels(part.target);
    badge.textContent = `${Math.round(size.width)} × ${Math.round(size.height)} px`;
    badge.classList.toggle('badge-inside', properties.top / canvas.height * preview.offsetHeight < 25);
    if (outline.parentElement !== preview) preview.append(outline);
    outline.hidden = false;
  }

  function refresh() {
    if (!active) return;
    const card = findCard(active.widget);
    if (!card) return setOutline(null);
    const parts = widgetElements.parts(card).filter(part => !part.sample);
    const options = parts.map(part => part.key);
    if (active.options !== options.join('|')) {
      const selected = active.list.value;
      active.options = options.join('|');
      active.list.replaceChildren(...parts.map(part => new Option(part.label, part.key)));
      if (options.includes(selected)) active.list.value = selected;
    }
    active.parts = parts;
    const part = current();
    const setting = part && active.widget.elements?.[part.key];
    const box = setting?.box ?? (part && widgetElements.boxOf(part));
    const pixels = part && canvasPixels(part.scope);
    active.visible.checked = !setting?.hidden;
    active.visible.disabled = !part;
    active.reset.disabled = !setting;
    for (const [key, field] of Object.entries(active.fields)) {
      field.disabled = !box || !pixels[key];
      if (!field.disabled) field.max = Math.round(pixels[key]);
      if (document.activeElement !== field) field.value = field.disabled ? '' : Math.round(box[key] * pixels[key] / 1000);
    }
    setOutline(part);
  }

  function schedule() {
    pending ??= requestAnimationFrame(() => { pending = undefined; refresh(); });
  }

  function save(setting) {
    const part = current();
    if (!part) return;
    const widget = active.widget;
    const next = { ...widget.elements };
    if (setting?.hidden || setting?.box) next[part.key] = setting;
    else delete next[part.key];
    if (Object.keys(next).length) widget.elements = next;
    else delete widget.elements;
    widgetElements.apply(findCard(widget), widget.elements);
    changed();
    refresh();
  }

  function edit(parent, widget) {
    const panel = node('details', 'widget-element-settings');
    const summary = node('summary', '', '元素布局');
    const form = node('div', 'widget-element-fields');
    const list = node('select');
    const listLabel = node('label', '', '卡片元素');
    listLabel.append(list);
    const visibility = node('label', 'widget-element-visibility');
    const visible = node('input');
    visible.type = 'checkbox';
    visibility.append(visible, ' 显示');
    const reset = node('button', '', '恢复此元素');
    reset.type = 'button';
    const fields = {};
    const dimensions = node('div', 'widget-element-dimensions');
    for (const [key, label] of Object.entries({ x: '横向位置（px）', y: '纵向位置（px）', width: '宽度（px）', height: '高度（px）' })) {
      const wrapper = node('label', '', label);
      const input = fields[key] = node('input');
      input.type = 'number';
      input.step = '1';
      input.min = ['width', 'height'].includes(key) ? '1' : '0';
      wrapper.append(input);
      dimensions.append(wrapper);
      input.addEventListener('change', () => {
        const part = current();
        if (!part) return;
        const currentSetting = widget.elements?.[part.key];
        const box = currentSetting?.box ?? widgetElements.boxOf(part);
        if (!box || !input.value || !input.validity.valid) return refresh();
        const pixels = canvasPixels(part.scope)[key];
        if (!pixels) return;
        if (input.valueAsNumber === Math.round(box[key] * pixels / 1000)) return;
        const values = { ...box, [key]: input.valueAsNumber / pixels * 1000 };
        if (key === 'x') values.x = Math.min(values.x, 1000 - box.width);
        if (key === 'y') values.y = Math.min(values.y, 1000 - box.height);
        save({ ...currentSetting, box: widgetElements.bound(values) });
      });
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
      });
    }
    form.append(listLabel, visibility, reset, dimensions, node('p', 'detail', '拖动移动 · 拉边框缩放 · Alt 暂停吸附'));
    panel.append(summary, form);
    parent.append(panel);
    list.addEventListener('change', refresh);
    visible.addEventListener('change', () => {
      const part = current();
      if (part) save({ ...widget.elements?.[part.key], hidden: !visible.checked });
    });
    reset.addEventListener('click', () => save());
    const settings = { panel, widget, list, visible, reset, fields, parts: [] };
    const outer = parent.closest('details');
    const deactivate = () => {
      if (active !== settings) return;
      active = undefined;
      outline.hidden = true;
    };
    outer.addEventListener('toggle', () => { if (!outer.open) panel.open = false; });
    panel.addEventListener('toggle', () => {
      if (!panel.open) { deactivate(); return; }
      if (active && active !== settings) active.panel.open = false;
      active = settings;
      schedule();
    });
  }

  function snap(box, axis, edge, neighbors, limit) {
    const { position, size } = axis;
    const start = box[position], length = box[size];
    const moving = edge ? [start + length] : [start, start + length / 2, start + length];
    const matches = [];
    const match = (from, to, sameSize = false) => {
      const delta = to - from;
      if (Math.abs(delta) <= limit) matches.push({ delta, line: to, sameSize });
    };
    for (const peer of neighbors) {
      const a = peer[position], b = a + peer[size];
      for (const own of moving) for (const guide of [a, (a + b) / 2, b]) match(own, guide);
      if (edge) match(start + length, start + peer[size], true);
    }
    matches.sort((a, b) => Number(b.sameSize) - Number(a.sameSize) || Math.abs(a.delta) - Math.abs(b.delta));
    for (const { delta, line } of matches) {
      const next = edge ? { ...box, [size]: box[size] + delta } : { ...box, [position]: box[position] + delta };
      if (next[position] >= 0 && next[size] >= 1 && next[position] + next[size] <= 1000)
        return { box: next, line };
    }
    return { box };
  }

  function showGuide(guide, axis, bounds, position) {
    guide.hidden = position === undefined;
    if (guide.hidden) return;
    const canvas = preview.getBoundingClientRect();
    const x = axis.position === 'x';
    const offset = (bounds[axis.side] - canvas[axis.side] + bounds[axis.size] * position / 1000) / canvas[axis.size];
    guide.style[axis.side] = offset * 100 + '%';
    const other = axes[x ? 1 : 0];
    guide.style[other.side] = (bounds[other.side] - canvas[other.side]) / canvas[other.size] * 100 + '%';
    guide.style[other.size] = bounds[other.size] / canvas[other.size] * 100 + '%';
    if (guide.parentElement !== preview) preview.append(guide);
  }

  outline.addEventListener('pointerdown', event => {
    const part = current();
    const box = part && widgetElements.boxOf(part);
    if (!box || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    outline.setPointerCapture(event.pointerId);
    const neighbors = active.parts.filter(peer => peer.key !== part.key && peer.scope === part.scope)
      .map(widgetElements.boxOf).filter(Boolean);
    neighbors.push({ x: 0, y: 0, width: 1000, height: 1000 });
    drag = { box, x: event.clientX, y: event.clientY, edge: event.target.dataset.edge ?? '',
      bounds: part.scope.getBoundingClientRect(), neighbors };
  });
  outline.addEventListener('pointermove', event => {
    if (!drag) return;
    const part = current();
    if (!part) return;
    const { box, edge, bounds } = drag;
    const dx = (event.clientX - drag.x) / bounds.width * 1000;
    const dy = (event.clientY - drag.y) / bounds.height * 1000;
    let next = { ...box };
    if (!edge) {
      next.x = Math.min(1000 - box.width, box.x + dx);
      next.y = Math.min(1000 - box.height, box.y + dy);
    } else {
      if (edge.includes('e')) next.width += dx;
      if (edge.includes('s')) next.height += dy;
    }
    next = widgetElements.bound(next);
    axes.forEach((axis, i) => {
      const result = event.altKey || edge && !edge.includes(axis.edge) ? { box: next } :
        snap(next, axis, edge, drag.neighbors, 6000 / bounds[axis.size]);
      next = result.box;
      showGuide(guides[i], axis, bounds, result.line);
    });
    save({ ...active.widget.elements?.[part.key], box: widgetElements.bound(next) });
  });
  outline.addEventListener('lostpointercapture', () => { drag = undefined; guides.forEach(guide => { guide.hidden = true; }); });
  function close() {
    if (active) active.panel.open = false;
    active = drag = undefined;
    outline.hidden = true;
    for (const guide of guides) guide.hidden = true;
  }
  return { edit, schedule, close };
};
