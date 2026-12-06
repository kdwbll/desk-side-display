'use strict';

// The map moves only the backdrop near the rim. Card text and media are painted separately.
window.setWidgetGlass = (() => {
  const selector = '.widget:not(.widget-image-card, .widget-weather-only, .high-contrast), .widget-weather';
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const supported = /\bChrome\//.test(navigator.userAgent) && window.ResizeObserver &&
    CSS.supports('backdrop-filter', 'url("#desk-glass")');
  const reduceTransparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const active = new Map();
  let definitions;
  let nextId = 0;

  function tag(name, attributes) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function edgeMap(width, height, radius) {
    const resolution = Math.min(1, 144 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(width * resolution));
    canvas.height = Math.max(2, Math.ceil(height * resolution));
    const context = canvas.getContext('2d');
    if (!context) return '';
    const map = context.createImageData(canvas.width, canvas.height);
    const edge = Math.min(15, Math.min(width, height) / 4);
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    for (let y = 0; y < canvas.height; y++) {
      const localY = (y + .5) / canvas.height * height - halfHeight;
      const dy = Math.abs(localY) - halfHeight + radius;
      for (let x = 0; x < canvas.width; x++) {
        const localX = (x + .5) / canvas.width * width - halfWidth;
        const dx = Math.abs(localX) - halfWidth + radius;
        const corner = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
        const distance = corner + Math.min(Math.max(dx, dy), 0) - radius;
        const taper = Math.max(0, Math.min(1, 1 + distance / edge));
        const magnitude = 108 * taper * taper * (3 - 2 * taper);
        const normalX = corner ? Math.max(dx, 0) / corner : Number(dx > dy);
        const normalY = corner ? Math.max(dy, 0) / corner : Number(dx <= dy);
        const i = (y * canvas.width + x) * 4;
        map.data[i] = 128 - Math.sign(localX) * normalX * magnitude;
        map.data[i + 1] = 128 - Math.sign(localY) * normalY * magnitude;
        map.data[i + 2] = 128;
        map.data[i + 3] = 255;
      }
    }
    context.putImageData(map, 0, 0);
    return canvas.toDataURL('image/png');
  }

  const resize = supported ? new ResizeObserver(entries => {
    for (const { target, borderBoxSize } of entries) {
      const optics = active.get(target);
      if (!optics) continue;
      const width = borderBoxSize?.[0]?.inlineSize ?? target.offsetWidth;
      const height = borderBoxSize?.[0]?.blockSize ?? target.offsetHeight;
      if (width < 12 || height < 12) {
        target.style.removeProperty('--glass-optics');
        continue;
      }
      const css = getComputedStyle(target);
      const limit = Math.min(width, height) / 2;
      const extent = css.getPropertyValue('--corner-extent').trim() || css.borderTopLeftRadius;
      const radius = Math.min(limit, extent.endsWith('%') ? limit * parseFloat(extent) / 50 : parseFloat(extent) || 0);
      const map = edgeMap(width, height, radius);
      if (!map) continue;
      optics.image.setAttribute('width', width);
      optics.image.setAttribute('height', height);
      optics.image.setAttribute('href', map);
      target.style.setProperty('--glass-optics', `url("#${optics.filter.id}")`);
    }
  }) : null;

  function observe(target) {
    if (!definitions) {
      const svg = tag('svg', { class: 'widget-glass-definitions', width: 0, height: 0, 'aria-hidden': 'true' });
      definitions = tag('defs', {});
      svg.append(definitions);
      document.body.append(svg);
    }
    const filter = tag('filter', { id: 'desk-glass-' + ++nextId, x: '0%', y: '0%', width: '100%', height: '100%',
      'color-interpolation-filters': 'sRGB' });
    const image = tag('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'surface' });
    const refraction = tag('feDisplacementMap', { in: 'SourceGraphic', in2: 'surface',
      scale: 18, xChannelSelector: 'R', yChannelSelector: 'G' });
    filter.append(image, refraction);
    definitions.append(filter);
    active.set(target, { filter, image });
    resize.observe(target, { box: 'border-box' });
  }

  return (root, style) => {
    root.dataset.glassStyle = style === 'refraction' ? style : 'soft';
    if (!resize) return;
    for (const [target, optics] of active) {
      if (target.isConnected && !reduceTransparency.matches && target.closest('[data-glass-style="refraction"]')) continue;
      resize.unobserve(target);
      target.style.removeProperty('--glass-optics');
      optics.filter.remove();
      active.delete(target);
    }
    if (style !== 'refraction' || reduceTransparency.matches) return;
    for (const target of root.querySelectorAll(selector)) {
      if (!active.has(target)) observe(target);
    }
  };
})();
