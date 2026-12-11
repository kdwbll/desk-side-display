'use strict';

// Older WebKit and Chromium need a path for corners whose curvature starts at zero.
(() => {
  if (CSS.supports('corner-shape', 'squircle') || !window.ResizeObserver ||
      !CSS.supports('clip-path', 'path("M0 0 L1 0 L1 1 Z")')) return;

  const selector = '.widget:not(.widget-weather-only), .widget-weather:not([data-shape="round"], [data-shape="capsule"]), ' +
    '.widget-v2-history-entry, .widget-v2-button, .widget-precision-ruler, .console-header ~ section, .widget-layout-preview, .page-widget-editor, .lyric-preview';
  const observed = new WeakSet();

  function contour(width, height, radius, inset = 0) {
    const r = Math.max(0, radius - inset);
    const right = width - inset;
    const bottom = height - inset;
    const corners = [
      [right - r, inset, 1, 0, 0, 1],
      [right, bottom - r, 0, 1, -1, 0],
      [inset + r, bottom, -1, 0, 0, -1],
      [inset, inset + r, 0, -1, 1, 0]
    ];

    return `M${inset + r} ${inset}` + corners.map(([x, y, dx, dy, nx, ny]) => {
      const point = (u, v) => `${x + r * (u * dx + v * nx)} ${y + r * (u * dy + v * ny)}`;
      // Two symmetric cubic segments meet with equal tangent and curvature.
      return `L${point(0, 0)} C${point(.36, 0)} ${point(.68, 0)} ${point(.84, .16)} C${point(1, .32)} ${point(1, .64)} ${point(1, 1)}`;
    }).join(' ') + 'Z';
  }

  const resize = new ResizeObserver(entries => {
    for (const entry of entries) {
      const { target } = entry;
      const box = entry.borderBoxSize?.[0];
      const width = box?.inlineSize ?? target.offsetWidth;
      const height = box?.blockSize ?? target.offsetHeight;
      if (width < 3 || height < 3) continue;
      const style = getComputedStyle(target);
      const size = style.getPropertyValue('--corner-extent').trim();
      const extent = Number.parseFloat(size) * (size.endsWith('em') ? Number.parseFloat(style.fontSize) : 1);
      if (!(extent > 0)) continue;
      const radius = Math.min(extent, width / 2, height / 2);
      const outer = contour(width, height, radius);
      target.style.setProperty('--continuous-outline', `path("${outer}")`);
      // Absolute children are clipped at the padding box when the card scrolls or clips its image.
      const borders = ['Top', 'Right', 'Bottom', 'Left'].map(side => parseFloat(style['border' + side + 'Width']) || 0);
      const [top, right, bottom, left] = borders;
      const rimWidth = width - left - right;
      const rimHeight = height - top - bottom;
      if (rimWidth > 2 && rimHeight > 2) {
        const rimRadius = Math.max(0, Math.min(radius - Math.max(...borders), rimWidth / 2, rimHeight / 2));
        const rim = contour(rimWidth, rimHeight, rimRadius) + ' ' + contour(rimWidth, rimHeight, rimRadius, 1);
        target.style.setProperty('--continuous-rim', `path(evenodd, "${rim}")`);
      } else target.style.removeProperty('--continuous-rim');
      target.setAttribute('data-continuous-corners', '');
    }
  });

  function track(element) {
    if (observed.has(element)) return;
    observed.add(element);
    resize.observe(element, { box: 'border-box' });
  }

  function visit(node, callback) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) callback(node);
    node.querySelectorAll(selector).forEach(callback);
  }

  visit(document.body, track);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes') {
        const tile = change.target;
        if (tile.matches(selector)) track(tile);
        else {
          resize.unobserve(tile);
          observed.delete(tile);
          tile.removeAttribute('data-continuous-corners');
        }
        continue;
      }
      for (const node of change.removedNodes) visit(node, tile => {
        if (tile.isConnected) return;
        resize.unobserve(tile);
        observed.delete(tile);
      });
      for (const node of change.addedNodes) visit(node, track);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-shape'] });
})();
