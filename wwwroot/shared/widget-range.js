'use strict';

window.createWidgetRange = (style, label, step, change) => {
  const { node } = deskWidgets;
  const clamp = value => Math.max(0, Math.min(1, value));
  const vertical = style === 'vertical';
  const dial = style === 'dial';
  const direction = dial ? 'dial' : vertical ? 'vertical' : 'horizontal';
  const element = node('div', 'widget-range widget-range-' + direction);
  const track = node('span', 'widget-range-track');
  const thumb = node('span', 'widget-range-thumb');
  const input = node('input', 'widget-control-slider');
  input.type = 'range';
  input.min = '0';
  input.setAttribute('aria-label', label);
  input.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
  track.append(thumb);
  element.append(track, input);

  const precision = node('div', 'widget-precision');
  const ruler = node('div', 'widget-precision-ruler');
  const marker = node('span', 'widget-precision-marker');
  const reading = node('span', 'widget-precision-reading');
  precision.setAttribute('aria-hidden', 'true');
  ruler.append(marker);
  precision.append(ruler, reading);
  let gesture;
  let removeOverlay;

  function paint(value, max, text, preciseText) {
    input.max = max;
    input.value = value;
    const fraction = input.valueAsNumber / max;
    element.style.setProperty('--range-fill', fraction * 100 + '%');
    if (dial) element.style.setProperty('--range-angle', (fraction * 270) + 'deg');
    input.setAttribute('aria-valuetext', text);
    precision.style.setProperty('--precision-x', fraction * 100 + '%');
    reading.textContent = preciseText;
  }

  function adjustPrecision(x) {
    const rect = ruler.getBoundingClientRect();
    if (!rect.width) return;
    change(Math.round(clamp((x - rect.left) / rect.width) * Number(input.max)));
  }

  function expand() {
    const card = element.closest('.widget');
    if (!gesture || !card || gesture.mode === 'scroll') return;
    clearTimeout(removeOverlay);
    precision.style.translate = '0 ' + card.scrollTop + 'px';
    card.append(precision);
    gesture.mode = 'precision';
    // Opening the larger control leaves the existing value in place until the finger moves horizontally.
    precision.getBoundingClientRect();
    precision.classList.add('is-open');
  }

  function finish() {
    if (!gesture) return;
    const { pointer, hold } = gesture;
    gesture = undefined;
    clearTimeout(hold);
    if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
    precision.classList.remove('is-open');
    if (precision.isConnected) removeOverlay = setTimeout(() => precision.remove(), 190);
  }

  function absolutePosition(event, rect) {
    return vertical ? (rect.bottom - event.clientY) / rect.height : (event.clientX - rect.left) / rect.width;
  }

  function scrollContainer() {
    let mixer;
    for (let candidate = element.parentElement; candidate; candidate = candidate.parentElement) {
      if (candidate.scrollHeight > candidate.clientHeight &&
          ['auto', 'scroll'].includes(getComputedStyle(candidate).overflowY)) return candidate;
      // An edited mixer may briefly fit all its rows. A vertical gesture must still never change its volume.
      if (candidate.classList.contains('widget-mixer-list')) mixer = candidate;
      if (candidate.classList.contains('widget')) break;
    }
    return mixer;
  }

  element.addEventListener('pointerdown', event => {
    if (input.disabled || gesture || !event.isPrimary || event.button !== 0) return;
    const rect = track.getBoundingClientRect();
    const value = input.valueAsNumber / Number(input.max);
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    const size = vertical ? rect.height : rect.width;
    const hit = dial ? value : clamp(absolutePosition(event, rect));
    const initial = Math.abs(hit - value) * size <= 10 ? value : hit;
    const scroller = scrollContainer();
    const scrollScale = scroller?.offsetHeight ? scroller.getBoundingClientRect().height / scroller.offsetHeight : 1;
    gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY, value: scroller ? value : initial,
      mode: scroller ? 'undecided' : 'adjust', scroller, scrollScale: scrollScale || 1, initial,
      travel: dial ? Math.max(100, size * 1.6) : size, hold: setTimeout(expand, 480) };
    if (!scroller && initial !== value) change(Math.round(initial * Number(input.max)));
  });

  element.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.pointer || input.disabled) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (gesture.mode === 'undecided') {
      if (Math.hypot(dx, dy) < 7) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        gesture.mode = 'scroll';
        clearTimeout(gesture.hold);
      } else {
        gesture.mode = 'adjust';
        if (!vertical && !dial) gesture.value = gesture.initial;
        if (vertical) gesture.travel = Math.max(100, gesture.scroller.clientWidth);
      }
    }
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (gesture.mode === 'scroll') {
      gesture.scroller.scrollTop -= dy / gesture.scrollScale;
      return;
    }
    if (gesture.mode === 'precision') {
      if (dx) adjustPrecision(gesture.x);
      return;
    }
    if (gesture.mode === 'adjust' && Math.hypot(dx, dy) > 2) {
      clearTimeout(gesture.hold);
      gesture.hold = setTimeout(expand, 480);
    }
    const motion = gesture.scroller ? dx : dial ? dx - dy : vertical ? -dy : dx;
    gesture.value = clamp(gesture.value + motion / gesture.travel);
    change(Math.round(gesture.value * Number(input.max)));
  });
  element.addEventListener('lostpointercapture', finish);
  element.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture?.pointer) return;
    if (gesture.mode === 'undecided') change(Math.round(gesture.initial * Number(input.max)));
    finish();
  });
  element.addEventListener('pointercancel', finish);
  element.addEventListener('contextmenu', event => { if (!input.disabled) event.preventDefault(); });
  input.addEventListener('input', () => change(input.valueAsNumber));
  input.addEventListener('keydown', event => {
    const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    const max = Number(input.max);
    if (delta == null && !['Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = delta == null ? (event.key === 'Home' ? 0 : max) : input.valueAsNumber + delta * step;
    change(Math.round(clamp(next / max) * max));
  });

  return { element, input, paint, finish, get dragging() { return Boolean(gesture); } };
};
