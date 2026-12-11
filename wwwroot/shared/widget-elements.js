'use strict';

window.widgetElements = (() => {
  const cardParts = [
    ['title', '标题', ':scope > .widget-label, .widget-telemetry-heading > .widget-label'],
    ['icon', '标题图标', '.widget-telemetry-heading > :is(.widget-v2-symbol, img), :scope > .widget-paper-icon'],
    ['body', '主文字／读数', '.widget-value, .widget-emoji-value'],
    ['detail', '辅助文字', ':scope > .widget-detail'],
    ['ring', '仪表圆环', ':scope > .widget-gauge > .widget-gauge-graphic'],
    ['clock', '表盘', ':scope > .widget-clock-dial'],
    ['picture', '图片／封面', ':scope > .widget-card-image, :scope > .widget-music-cover'],
    ['empty', '空状态提示', ':scope > :is(.widget-card-image-empty, .widget-v2-empty)'],
    ['song', '曲名', ':scope > .widget-music-title'],
    ['progress', '播放进度条', ':scope > .widget-music-progress'],
    ['previous', '上一首按钮', '.widget-music-button[data-action=previous]'],
    ['play', '播放／暂停按钮', '.widget-music-button[data-action=toggle]'],
    ['next', '下一首按钮', '.widget-music-button[data-action=next]'],
    ['keys', '按键组合', ':scope > .widget-keycaps'],
    ['source', '数据来源', ':scope > .widget-v2-credit'],
    ['action', '操作按钮', ':scope > .widget-v2-trigger']
  ];
  const controlParts = [
    ['cover', '媒体预览图', '.widget-seek-track > .widget-music-cover'],
    ['media', '媒体名称', '.widget-seek-title'],
    ['readout', '控制读数', '.widget-control-reading'],
    ['mute', '静音按钮', '.widget-control-mute'],
    ['control', '滑块／旋钮', '.widget-range']
  ];
  const blockParts = [
    ['label', '标签', ':scope > .widget-v2-label'],
    ['value', '正文／数值', '.widget-v2-value'],
    ['chart', '趋势图', '.widget-trend-chart'],
    ['ring', '圆环', '.widget-gauge-graphic'],
    ['bar', '进度条', ':scope > .widget-v2-bar'],
    ['button', '按钮', ':scope > .widget-v2-button'],
    ['dial', '表盘', '.widget-v2-dial'],
    ['picture', '图片', '.widget-v2-image'],
    ['files', '文件列表', ':scope > .widget-v2-files'],
    ['icon', '图标', ':scope > :is(.widget-v2-symbol, .widget-v2-icon-image)'],
    ['place', '地点', '.weather-place'], ['condition', '天气状况', '.weather-condition'],
    ['temperature', '温度', '.weather-temperature'], ['illustration', '天气动效', '.weather-sky'],
    ['feels', '体感', '.weather-stat:nth-child(1)'], ['humidity', '湿度', '.weather-stat:nth-child(2)'],
    ['wind', '风速', '.weather-stat:nth-child(3)'], ['attribution', '天气数据来源', '.weather-credit'],
    ['time', '时间读数', '.widget-timer time'], ['phase', '计时阶段', '.widget-focus-phase'],
    ['toggle', '开始／暂停按钮', '.widget-timer-controls > button:nth-child(1)'],
    ['reset', '重置按钮', '.widget-timer-controls > button:nth-child(2)'],
    ['lap', '计次按钮', '.widget-timer-controls > button:nth-child(3)'],
    ['presets', '计时快捷档位', '.widget-quick-presets'], ['laps', '计次列表', '.widget-laps'],
    ['calendar', '日历', '.widget-calendar'], ['history', '剪贴板列表', '.widget-v2-history-list'],
    ['channels', '混音器列表', '.widget-mixer-list'], ['empty', '无音频提示', '.widget-mixer-empty']
  ];

  function parts(card) {
    const result = [];
    function add(container, prefix, name, definitions, scope = card, sample = 0) {
      for (const [key, label, selector] of definitions) {
        const target = container.querySelector(selector);
        if (target) result.push({ key: prefix + key, label: name + label, target, scope, sample });
      }
    }
    add(card, '', '', cardParts);
    card.querySelectorAll(':scope > .widget-keycaps kbd').forEach((target, index) => {
      result.push({ key: `key-${index + 1}`, label: `按键 ${index + 1} · ${target.textContent}`, target, scope: card, sample: 0 });
    });
    const blocks = card.querySelectorAll(':scope > .widget-v2-layout > .widget-v2-block');
    blocks.forEach((block, i) => {
      const prefix = `block-${i + 1}-`;
      const label = blocks.length > 1 ? `${i + 1} · ` : '';
      add(block, prefix, label, blockParts);
      if (!block.classList.contains('widget-v2-mixer')) add(block, prefix, label, controlParts);
      block.querySelectorAll('.widget-quick-presets button').forEach((target, index) => {
        result.push({ key: `${prefix}preset-${index + 1}`, label: label + `计时档位 ${index + 1}`, target, scope: card, sample: 0 });
      });
      block.querySelectorAll('.widget-mixer-channel').forEach((row, index) => {
        add(row, prefix + 'channel-', label + '每个应用 · ', [
          ['name', '名称', '.widget-control-app-name'], ...controlParts
        ], row, index);
      });
      block.querySelectorAll('.widget-v2-history-entry').forEach((row, index) => {
        add(row, prefix + 'entry-', label + '每条记录 · ', [
          ['content', '内容', '.widget-v2-history-content'], ['time', '时间', '.widget-v2-history-time']
        ], row, index);
      });
    });
    return result.sort((a, b) => a.target === b.target ? 0 :
      a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  }

  function boxOf(part) {
    const { scope, target } = part;
    const area = scope.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!area.width || !area.height || !box.width || !box.height) return null;
    return bound({ x: (box.left - area.left) / area.width * 1000, y: (box.top - area.top) / area.height * 1000,
      width: box.width / area.width * 1000, height: box.height / area.height * 1000 });
  }

  function bound(box) {
    const limit = (value, min, max) => Math.round(Math.max(min, Math.min(max, value)));
    const x = limit(box.x, 0, 999), y = limit(box.y, 0, 999);
    return { x, y, width: limit(box.width, 1, 1000 - x), height: limit(box.height, 1, 1000 - y) };
  }

  function apply(card, settings = {}) {
    const configured = Object.keys(settings).length ? parts(card).filter(part => Object.hasOwn(settings, part.key)) : [];
    const previous = card.querySelectorAll('[data-widget-part-placed], [data-widget-part-hidden]');
    if (!configured.length && !previous.length) return;
    // Measuring the natural layout can temporarily remove overflow created by a resized element.
    const scrolling = [card, ...card.querySelectorAll('.widget-mixer-list, .widget-v2-history-list, .widget-v2-layout')]
      .flatMap(element => element.scrollTop ? [[element, element.scrollTop]] : []);
    for (const target of previous) {
      target.removeAttribute('data-widget-part-placed');
      target.removeAttribute('data-widget-part-hidden');
      for (const name of ['--part-translate', '--part-scale']) target.style.removeProperty(name);
    }
    for (const { key, target } of configured) if (settings[key]?.hidden) target.setAttribute('data-widget-part-hidden', '');
    for (const { key, scope, target } of configured) {
      const box = settings[key]?.box;
      if (!box || target.hasAttribute('data-widget-part-hidden') || !target.getClientRects().length) continue;
      target.setAttribute('data-widget-part-placed', getComputedStyle(target).display === 'inline' ? 'inline' : '');
      const area = scope.getBoundingClientRect();
      const old = target.getBoundingClientRect();
      const width = target.offsetWidth, height = target.offsetHeight;
      if (!width || !height || !old.width || !old.height || !area.width || !area.height) continue;
      const dx = (area.left + area.width * box.x / 1000 - old.left) * width / old.width;
      const dy = (area.top + area.height * box.y / 1000 - old.top) * height / old.height;
      target.style.setProperty('--part-translate', `${dx}px ${dy}px`);
      target.style.setProperty('--part-scale', `${area.width * box.width / (1000 * old.width)} ${area.height * box.height / (1000 * old.height)}`);
    }
    for (const [element, top] of scrolling) if (element.scrollTop !== top) element.scrollTop = top;
  }

  function observe(card, getSettings, after = () => {}) {
    let frame;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!card.isConnected) return;
        apply(card, getSettings());
        after();
      });
    };
    const resize = new ResizeObserver(refresh);
    resize.observe(card);
    const content = new MutationObserver(records => {
      if (records.some(record => record.type !== 'attributes' || (record.oldValue !== null) !== record.target.hidden)) refresh();
    });
    content.observe(card, { subtree: true, childList: true, characterData: true, attributeOldValue: true, attributeFilter: ['hidden'] });
    refresh();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); content.disconnect(); };
  }
  return { parts, apply, boxOf, bound, observe };
})();
