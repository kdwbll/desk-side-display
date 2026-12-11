'use strict';

window.widgetV2 = (() => {
  const { node, metrics, byteRate, styleWidget } = deskWidgets;
  const iconBase = new URL('./icons/', document.currentScript.src);
  const pictureIcons = new Set(['disk', 'network', 'volume', 'battery', 'calendar-time', 'progress-time',
    'focus-time', 'stopwatch-time', 'world-time', 'quick-time']);
  const telemetryIcons = new Map([
    ['desk.disk', 'disk'], ['desk.network', 'network'], ['desk.volume', 'volume'],
    ['desk.battery', 'battery'], ['desk.timer', 'clock'], ['desk.stopwatch', 'stopwatch-time'],
    ['desk.pomodoro', 'focus-time'], ['desk.calendar', 'calendar-time'], ['desk.time-progress', 'progress-time'],
    ['desk.world-clock', 'world-time'], ['desk.quick-timer', 'quick-time'],
    ['desk.volume-control', 'volume'], ['desk.hardware-trend', 'progress-time'],
    ['desk.disk-io', 'disk'], ['desk.gateway-latency', 'network']
  ]);
  const token = /\{\{([a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*)\}\}/g;
  const actionsByTile = new WeakMap();
  const icons = {
    clock: '◷', battery: '▰', network: '◉', volume: '♪', notification: '◈',
    file: '▤', image: '▧', sun: '☀', cloud: '☁', arrow: '↗', music: '♫'
  };
  const units = {
    ...Object.fromEntries(Object.entries(metrics).map(([id, [, unit]]) => [id, unit])),
    'power.percent': '%', 'volume.percent': '%', 'microphone.percent': '%', 'weather.temperature': '°C', 'weather.feels': '°C',
    'weather.humidity': '%', 'weather.wind': ' km/h',
    'time.weekprogress': '%', 'time.monthprogress': '%', 'time.yearprogress': '%',
    'network.up': ' B/s', 'network.down': ' B/s', 'network.latency': ' ms',
    'music.positionms': ' ms', 'music.durationms': ' ms'
  };
  const serverGroups = new Set(['clipboard', 'notification', 'window', 'volume', 'microphone', 'audio',
    'power', 'network', 'weather', 'api']);
  const frames = {
    fade: [{ opacity: .25 }, { opacity: 1 }],
    pulse: [{ opacity: 1 }, { opacity: .62 }, { opacity: 1 }],
    slide: [{ opacity: .4, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
    bounce: [{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }]
  };
  const formatters = new Map();
  const wallClocks = new WeakMap();

  function dateFormatter(locale, options) {
    const key = JSON.stringify([locale, options]);
    if (formatters.has(key)) return formatters.get(key);
    let formatter;
    try { formatter = new Intl.DateTimeFormat(locale, options); }
    catch { formatter = new Intl.DateTimeFormat('zh-CN', { ...options, timeZone: undefined }); }
    if (formatters.size >= 64) formatters.clear();
    formatters.set(key, formatter);
    return formatter;
  }

  function localClock(now, timeZone) {
    let zones = wallClocks.get(now);
    if (!zones) wallClocks.set(now, zones = new Map());
    if (zones.has(timeZone)) return zones.get(timeZone);
    const options = {
      timeZone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23'
    };
    const parts = dateFormatter('en-US', options).formatToParts(now);
    const get = name => Number(parts.find(part => part.type === name)?.value) || 0;
    const clock = { year: get('year'), month: get('month') - 1, day: get('day'),
      h: get('hour'), m: get('minute'), s: get('second') + now.getMilliseconds() / 1000 };
    zones.set(timeZone, clock);
    return clock;
  }

  function duration(value) {
    if (!Number.isFinite(value)) return null;
    const seconds = Math.max(0, Math.floor(value / 1000));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function raw(source, { now, state, hardware, data }, format) {
    if (!source) return null;
    if (source === 'time') return dateFormatter(format.locale ?? 'zh-CN', {
      timeZone: format.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: format.hourCycle ?? 'h23'
    }).format(now);
    if (source === 'date') return dateFormatter(format.locale ?? 'zh-CN', {
      timeZone: format.timeZone, dateStyle: format.dateStyle ?? 'full'
    }).format(now);
    if (source.startsWith('time.')) {
      const { year, month, day, h, m, s } = localClock(now, format.timeZone);
      if (source === 'time.second') return s;
      if (source === 'time.minute') return m + s / 60;
      if (source === 'time.hour') return h + m / 60 + s / 3600;
      const time = ((h * 60 + m) * 60 + s) / 86400;
      if (source === 'time.dayprogress') return time * 100;
      const stamp = Date.UTC(year, month, day);
      if (source === 'time.weekprogress') return ((new Date(stamp).getUTCDay() + 6) % 7 + time) * (100 / 7);
      if (source === 'time.monthprogress')
        return (day - 1 + time) * (100 / new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
      const dayMs = 86400000;
      const elapsedYear = (stamp - Date.UTC(year, 0, 1)) / dayMs + time;
      const yearDays = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / dayMs;
      return source === 'time.yearprogress' ? (elapsedYear / yearDays) * 100 : null;
    }
    const music = {
      'music.title': state?.song?.title, 'music.artist': state?.song?.artist, 'music.playing': state?.playing,
      'music.progress': duration(state?.positionMs), 'music.duration': duration(state?.durationMs),
      'music.positionms': state?.positionMs, 'music.durationms': state?.durationMs,
      'media.cover': state?.cover, 'media.wallpaper': state?.wallpaper, 'gpu.name': hardware?.gpuName
    };
    if (Object.hasOwn(music, source)) return music[source];
    if (Object.hasOwn(metrics, source)) return hardware?.values?.[source];
    return data && Object.hasOwn(data, source) ? data[source] : null;
  }

  function typed(value, type) {
    if (value == null) return null;
    if (type === 'number') return Number.isFinite(value) ? value : null;
    if (type === 'boolean') return typeof value === 'boolean' ? value : null;
    if (type === 'text' || type === 'image') return typeof value === 'string' ? value : null;
    if (type === 'files') return Array.isArray(value) ? value : null;
    return value;
  }

  function display(value, source, format, fallback) {
    if (typeof value === 'string' && !value.startsWith('data:image/')) return value;
    if (typeof value === 'boolean') return value ? '是' : '否';
    if (!Number.isFinite(value)) return fallback;
    if (source === 'network.latency' && value === 0 && format.unit == null && format.digits == null) return '<1 ms';
    const speed = format.unit == null && ['network.up', 'network.down', 'disk.read', 'disk.write'].includes(source);
    const [scale, unit] = speed
      ? byteRate(value)
      : [1, format.unit ?? units[source] ?? ''];
    const amount = value / scale;
    const digits = format.digits ?? (speed || /^(ram|disk)\./.test(source ?? '') ? 1 : 0);
    let number;
    try {
      number = new Intl.NumberFormat(format.locale ?? 'zh-CN', { maximumFractionDigits: digits }).format(amount);
    } catch { number = Number(amount.toFixed(digits)).toString(); }
    return number + unit;
  }

  function text(template, context, format, fallback) {
    return (template ?? '').replace(token, (_, key) => display(raw(key, context, format), key, format, fallback));
  }

  function short(value, limit = 160) {
    const chars = [...value];
    return chars.length <= limit ? value : chars.slice(0, Math.max(0, limit - 1)).join('') + '…';
  }

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function safeMedia(value) {
    if (typeof value !== 'string') return null;
    if (/^\/media\/(cover|wallpaper)\?v=[0-9a-f]+$/i.test(value)) return value;
    return value.length < 250000 && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(value) ? value : null;
  }

  function setMedia(image, value) {
    const url = safeMedia(value);
    if (url && image.getAttribute('src') !== url) image.src = url;
    if (!url) image.removeAttribute('src');
    image.hidden = !url;
    return !!url;
  }

  function range(block, value, context) {
    const id = block.source;
    const defaultMax = metrics[id]?.[2] ?? (id === 'time.second' || id === 'time.minute' ? 60 :
      id === 'time.hour' ? 24 : id === 'music.positionms' ? context.state?.durationMs : 100);
    const max = block.max ?? (typeof defaultMax === 'string' ? context.hardware?.values?.[defaultMax] : defaultMax);
    const min = block.min ?? 0;
    return Number.isFinite(value) && max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  }

  function makeBlock(block, index, parentFormat, execute, timerKey, telemetry) {
    const format = { ...parentFormat, ...Object.fromEntries(Object.entries(block.format ?? {}).filter(([, v]) => v != null)) };
    const fallback = block.fallback ?? '—';
    const box = node('div', 'widget-v2-block widget-v2-' + block.kind);
    if (block.span) box.style.gridColumn = 'span ' + block.span;
    if (block.rows) box.style.gridRow = 'span ' + block.rows;
    if (block.align) box.style.textAlign = block.align;
    if (block.fontScale) box.style.setProperty('--widget-scale', block.fontScale);
    const label = node('span', 'widget-v2-label');
    if ((block.label || block.kind === 'trend') && block.kind !== 'button') box.append(label);
    const line = node('span', 'widget-v2-value');
    const expected = { image: 'image', files: 'files', ring: 'number', progress: 'number' }[block.kind] ?? block.valueType;
    const paste = execute && block.action?.type === 'clipboard.paste';
    let clipboardVersion;

    function pasteButton(name) {
      const control = node('button', 'widget-v2-paste');
      control.type = 'button';
      control.setAttribute('aria-label', name);
      control.addEventListener('click', () => {
        if (clipboardVersion) execute('button-' + index, { clipboardVersion });
      });
      return control;
    }

    function bindClipboard(context) {
      clipboardVersion = context.data?.['clipboard.sequence'];
    }

    if (['volume', 'microphone', 'seek'].includes(block.kind)) {
      const control = deskWidgetControls.slider(block.kind, execute && (parameters => execute('button-' + index, parameters)), block.controlStyle);
      box.append(control.element);
      return { box, update(context) { updateLabel(context); control.update(context); } };
    }
    if (block.kind === 'mixer') {
      const control = deskWidgetControls.mixer(execute && (parameters => execute('button-' + index, parameters)), block.controlStyle);
      box.append(control.element);
      return { box, update(context) { updateLabel(context); control.update(context.data); } };
    }
    if (block.kind === 'trend') {
      const chart = deskWidgetControls.trend();
      box.append(line, chart.element);
      return { box, update(context) {
        updateLabel(context);
        if (!block.label) setText(label, metrics[block.source]?.[0] ?? '');
        setReading(line, display(raw(block.source, context, format), block.source, format, fallback));
        chart.update(context.hardware?.history, block.source, value => range(block, value, context));
      } };
    }
    if (block.kind === 'button') {
      const control = node('button', 'widget-v2-button');
      control.type = 'button';
      control.disabled = !execute;
      if (execute) control.addEventListener('click', () => execute('button-' + index));
      box.append(control);
      return { box, update: context => setText(control, short(text(block.text ?? block.label, context, format, fallback), 80)) };
    }
    if (block.kind === 'clock') {
      const face = node('span', 'widget-v2-dial');
      face.setAttribute('role', 'img');
      const hands = ['hour', 'minute', 'second'].map(name => node('i', 'widget-v2-hand ' + name));
      face.append(...hands);
      box.append(face);
      return { box, update(context) {
        updateLabel(context);
        const { h, m, s } = localClock(context.now, format.timeZone);
        const angles = [30 * h + .5 * m, 6 * m + .1 * s, 6 * s];
        hands.forEach((hand, i) => { hand.style.rotate = angles[i] + 'deg'; });
        face.setAttribute('aria-label', raw('time', context, format));
      } };
    }
    if (block.kind === 'weather') {
      const card = deskWeather.make(block.shape ?? 'card', block.transparency ?? undefined);
      box.append(card.element);
      return { box, update(context) {
        updateLabel(context);
        card.update(context.data, format);
      } };
    }
    if (block.kind === 'history') {
      const list = node('ul', 'widget-v2-history-list');
      const canPaste = execute && block.action?.type === 'clipboard.history.paste';
      let previousIds;
      box.append(list);
      return { box, update(context) {
        const value = raw(block.source, context, format);
        const entries = Array.isArray(value) ? value.slice(0, 25) : [];
        const ids = entries.map(entry => entry.id + ':' + entry.copiedAt).join('|');
        if (ids !== previousIds) {
          const scroll = list.scrollTop;
          list.replaceChildren(...entries.map(entry => historyRow(entry, canPaste ?
            () => execute('button-' + index, { historyItem: entry.id }) : null, format)));
          list.scrollTop = scroll;
          previousIds = ids;
        }
        return entries.length > 0;
      } };
    }
    if (block.kind === 'image') {
      const image = node('img', 'widget-v2-image');
      const button = paste ? pasteButton('粘贴剪贴板图片') : null;
      if (button) {
        button.append(image);
        box.append(button, line);
      } else box.append(image, line);
      return { box, update(context) {
        updateLabel(context);
        image.alt = label.textContent || '组件图片';
        const present = setMedia(image, typed(raw(block.source, context, format), expected));
        line.hidden = present;
        if (button) {
          bindClipboard(context);
          button.hidden = !present;
          button.disabled = !clipboardVersion;
        }
        setText(line, fallback);
        return present;
      } };
    }
    if (block.kind === 'files') {
      const list = node('ul', 'widget-v2-files');
      let previous;
      let previousVersion;
      box.append(list, line);
      return { box, update(context) {
        updateLabel(context);
        const files = typed(raw(block.source, context, format), expected);
        const present = !!files?.length;
        line.hidden = present;
        setText(line, fallback);
        if (paste) bindClipboard(context);
        const version = block.source === 'clipboard.files' ? context.data?.['clipboard.sequence'] : undefined;
        if (files === previous || (present && version && version === previousVersion)) return present;
        previous = files;
        previousVersion = version;
        list.replaceChildren(...(files ?? []).slice(0, 6).map(file => {
          const item = node('li');
          const button = paste ? pasteButton((file.name ?? '文件') + '，粘贴当前剪贴板') : null;
          if (button) {
            button.disabled = !clipboardVersion;
            item.append(button);
          }
          const container = button ?? item;
          const image = node('img');
          image.alt = '';
          const icon = block.fileDisplay === 'icon' ? file.icon : file.thumbnail ?? file.icon;
          container.append(setMedia(image, icon) ? image : node('span', '', icons.file));
          container.append(node('span', '', short(file.name ?? '文件', block.maxLength ?? 40)));
          return item;
        }));
        return present;
      } };
    }
    if (block.kind === 'timer' || block.kind === 'stopwatch' || block.kind === 'pomodoro') {
      const key = timerKey && timerKey + ':' + index;
      const timer = block.kind === 'stopwatch' ? deskTimer.stopwatch(key) : block.kind === 'pomodoro'
        ? deskTimer.pomodoro(block.focus ?? {}, key) : deskTimer.make(block.durationSeconds ?? 300, key, block.presetSeconds);
      box.append(timer.element);
      return { box, update(context) { updateLabel(context); timer.update(context.now); return true; } };
    }
    if (block.kind === 'calendar') {
      const calendar = makeCalendar(format);
      box.append(calendar.element);
      return { box, update(context) { updateLabel(context); calendar.update(context.now); return true; } };
    }
    if (block.kind === 'icon') {
      box.append(makeIcon(block.icon));
      return { box, update: updateLabel };
    }
    const progress = block.kind === 'ring' || block.kind === 'progress';
    if (progress) {
      const meter = node('span', block.kind === 'ring' ? 'widget-gauge widget-v2-meter' : 'widget-v2-bar');
      if (block.kind === 'ring') meter.append(node('span', 'widget-gauge-graphic'), line);
      meter.setAttribute('role', 'progressbar');
      if (block.label) meter.setAttribute('aria-label', block.label);
      box.append(meter);
      if (block.kind === 'progress') box.append(line);
      return { box, update(context) {
        updateLabel(context);
        const value = typed(raw(block.source, context, format), expected);
        const ratio = range(block, value, context);
        const formatted = display(value, block.source, format, fallback);
        meter.style.setProperty('--widget-progress', ratio * 100 + '%');
        meter.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        meter.setAttribute('aria-valuetext', formatted);
        meter.setAttribute('aria-label', label.textContent || block.source);
        setText(line, short(formatted, block.maxLength ?? 50));
      } };
    }
    const button = paste ? pasteButton('粘贴剪贴板文本') : null;
    if (button) {
      button.append(line);
      box.append(button);
    } else box.append(line);
    return { box, update(context) {
      updateLabel(context);
      const source = typed(raw(block.source, context, format), expected);
      const value = block.source === 'clipboard.text' && typeof source === 'string'
        ? source.trim() ? source : '空白文本'
        : block.source ? display(source, block.source, format, fallback) : text(block.text, context, format, fallback);
      const present = block.source ? source != null && source !== '' : value !== '';
      if (button) {
        bindClipboard(context);
        button.disabled = !clipboardVersion || !present;
      }
      const shown = short(value || fallback, block.maxLength ?? 160);
      if (telemetry && block.kind === 'value') setReading(line, shown);
      else setText(line, shown);
      return present;
    } };

    function updateLabel(context) {
      if (block.label) setText(label, short(text(block.label, context, format, fallback), 100));
    }
  }

  function setReading(line, value) {
    if (line.textContent === value) return;
    const parts = value.match(/^(.*?)(\s*(?:GiB|MiB\/s|KiB\/s|B\/s|ms|%))$/u);
    if (parts) line.replaceChildren(parts[1], node('span', 'widget-reading-unit', parts[2]));
    else line.textContent = value;
  }

  function makeCalendar(format) {
    const element = node('table', 'widget-calendar');
    const caption = node('caption');
    const week = node('tr');
    const head = node('thead');
    const days = node('tbody');
    const locale = format.locale ?? 'zh-CN';
    const weekday = dateFormatter(locale, { weekday: 'narrow', timeZone: 'UTC' });
    const period = dateFormatter(locale, { year: 'numeric', month: 'long', calendar: 'gregory', timeZone: format.timeZone });
    for (let i = 0; i < 7; i++) {
      const cell = node('th', '', weekday.format(new Date(Date.UTC(2024, 0, 1 + i))));
      cell.scope = 'col';
      week.append(cell);
    }
    head.append(week);
    element.append(caption, head, days);
    let lastDate;
    return { element, update(now) {
      const { year, month, day } = localClock(now, format.timeZone);
      const stamp = Date.UTC(year, month, day);
      if (lastDate === stamp) return;
      lastDate = stamp;
      caption.textContent = period.format(now);
      const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
      const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const rows = [];
      for (let start = 1 - offset; start <= count; start += 7) {
        const row = node('tr');
        for (let n = start; n < start + 7; n++) {
          const cell = node('td');
          if (n >= 1 && n <= count) {
            if (n === day) {
              cell.setAttribute('aria-current', 'date');
              cell.append(node('span', 'widget-calendar-today', String(n)));
            } else cell.textContent = String(n);
          }
          row.append(cell);
        }
        rows.push(row);
      }
      days.replaceChildren(...rows);
    } };
  }

  function historyRow(entry, paste, format) {
    const row = node('li');
    const body = node(paste ? 'button' : 'div', 'widget-v2-history-entry');
    if (paste) {
      body.type = 'button';
      body.addEventListener('click', paste);
    }
    row.append(body);
    const content = node('span', 'widget-v2-history-content');
    const time = node('time', 'widget-v2-history-time');
    const copiedAt = new Date(entry.copiedAt);
    if (Number.isFinite(copiedAt.getTime())) {
      time.dateTime = copiedAt.toISOString();
      const today = copiedAt.toDateString() === new Date().toDateString();
      time.textContent = dateFormatter(format.locale ?? 'zh-CN', {
        month: today ? undefined : 'numeric', day: today ? undefined : 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: format.hourCycle ?? 'h23', timeZone: format.timeZone
      }).format(copiedAt);
    }
    if (entry.kind === 'image') {
      const image = node('img', 'widget-v2-history-image');
      image.alt = '剪贴板图片';
      image.draggable = false;
      content.append(setMedia(image, entry.image) ? image : node('span', '', '剪贴板图片'));
    } else if (entry.kind === 'files') {
      for (const file of (entry.files ?? []).slice(0, 6)) {
        const item = node('span', 'widget-v2-history-file');
        const image = node('img');
        image.alt = '';
        image.draggable = false;
        item.append(setMedia(image, file.icon) ? image : node('span', '', icons.file));
        item.append(node('span', '', short(file.name ?? '文件', 100)));
        content.append(item);
      }
    } else {
      content.classList.add('widget-v2-history-text');
      content.textContent = entry.text?.trim() ? entry.text : '空白文本';
    }
    body.append(content, time);
    return row;
  }

  function makeIcon(name) {
    const icon = pictureIcons.has(name) ? node('img', 'widget-v2-icon-image')
      : node('span', 'widget-v2-symbol', icons[name] ?? '•');
    if (icon.tagName === 'IMG') {
      icon.alt = '';
      icon.src = new URL(name + '.png', iconBase).href;
    }
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }

  function make(widget, run, interactive = false) {
    const manifest = widget.manifest;
    const tile = node('article', 'widget widget-' + widget.size + ' widget-v2');
    styleWidget(tile, widget);
    const execute = run ? (trigger, parameters) => run(widget, trigger, parameters) : null;
    if (execute && manifest.actions) actionsByTile.set(tile, { actions: manifest.actions, execute });
    const title = node('span', 'widget-label', widget.name);
    if (manifest.widget === 'desk.app-launcher') tile.classList.add('widget-app-launcher');
    const iconName = telemetryIcons.get(manifest.widget);
    if (iconName) {
      tile.classList.add('widget-telemetry', 'widget-telemetry-' + iconName);
      tile.dataset.telemetry = manifest.widget;
      const header = node('div', 'widget-telemetry-heading');
      header.append(makeIcon(iconName), title);
      tile.append(header);
    } else tile.append(title);
    const grid = node('div', 'widget-v2-layout');
    const layout = manifest.layout ?? {};
    grid.style.setProperty('--columns', layout.columns ?? 2);
    grid.style.setProperty('--gap', (layout.gap ?? 8) + 'px');
    tile.style.setProperty('--padding', (layout.padding ?? 10) + 'px');
    if (layout.align) grid.style.textAlign = layout.align;
    const blocks = manifest.blocks?.length ? manifest.blocks : [
      manifest.gauge ? { kind: 'ring', source: manifest.gauge, span: layout.columns ?? 2 } :
        { kind: 'text', text: manifest.template, span: layout.columns ?? 2 },
      ...(manifest.detail || (manifest.gauge && manifest.template) ? [{
        kind: 'text', text: [manifest.gauge && manifest.template, manifest.detail].filter(Boolean).join(' · '),
        span: layout.columns ?? 2
      }] : [])
    ];
    const weatherOnly = blocks.length === 1 && blocks[0].kind === 'weather';
    if (blocks.some(block => block.kind === 'history')) tile.classList.add('widget-with-history');
    if (blocks.length === 1 && blocks[0].kind === 'mixer') tile.classList.add('widget-mixer-only');
    const showTitle = Boolean(widget.name.trim()) && !weatherOnly;
    title.hidden = !showTitle;
    if (weatherOnly) tile.classList.add('widget-weather-only');
    for (const name of ['light', 'dark']) {
      const palette = manifest.theme?.[name] ?? {};
      for (const style of ['foreground', 'background', 'accent'])
        if (palette[style]) tile.style.setProperty('--' + name + '-' + style, palette[style]);
    }
    if (manifest.theme?.highContrast) tile.classList.add('high-contrast');
    const parts = blocks.map((block, index) => makeBlock(block, index, manifest.format ?? {}, execute,
      interactive ? widget.id : null, Boolean(iconName)));
    grid.append(...parts.map(part => part.box));
    tile.append(grid);
    const empty = manifest.empty ? node('p', 'widget-v2-empty', manifest.empty.text) : null;
    if (empty) {
      if (manifest.empty.color) empty.style.color = manifest.empty.color;
      empty.style.opacity = manifest.empty.opacity ?? .52;
      empty.style.fontSize = (manifest.empty.fontScale ?? .76) + 'em';
      empty.hidden = true;
      tile.append(empty);
    }
    if (!blocks.some(block => block.kind === 'weather') && references(manifest).some(key => key.startsWith('weather.'))) {
      const credit = node('a', 'widget-v2-credit', '天气数据 · Open-Meteo');
      credit.href = 'https://open-meteo.com/';
      credit.target = '_blank';
      credit.rel = 'noopener noreferrer';
      tile.append(credit);
    }
    const gestures = manifest.actions ?? {};
    if (gestures.tap) {
      const button = node('button', 'widget-v2-button widget-v2-trigger',
        ['执行', widget.name.trim()].filter(Boolean).join(' · '));
      button.type = 'button';
      button.disabled = !execute;
      if (execute) button.addEventListener('click', () => execute('tap'));
      tile.append(button);
    }
    for (const [trigger, label] of [['longPress', '执行长按动作'], ['swipeLeft', '执行左滑动作'],
      ['swipeRight', '执行右滑动作']]) {
      if (!execute || !gestures[trigger]) continue;
      const button = node('button', 'widget-v2-button widget-v2-assist', label);
      button.type = 'button';
      button.addEventListener('click', () => execute(trigger));
      tile.append(button);
    }
    const motion = manifest.motion;
    if (motion && frames[motion.type] && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      tile.animate(frames[motion.type], { duration: motion.durationMs ?? 600, easing: motion.easing ?? 'ease-out',
        iterations: motion.loop ? Infinity : 1 });
    }
    return { element: tile, update(context) {
      const frame = { ...context, now: context.now ?? new Date() };
      let visible = false;
      parts.forEach((part, index) => {
        const present = part.update(frame);
        const show = (!blocks[index].hideWhenEmpty || present !== false) && (!layout.firstPresent || !visible);
        part.box.hidden = !show;
        visible ||= show;
      });
      if (empty) {
        empty.hidden = visible;
        title.hidden = !visible || !showTitle;
        grid.hidden = !visible;
      }
    } };
  }

  function gesture(origin, trigger) {
    const actions = origin && actionsByTile.get(origin.closest('.widget-v2'));
    if (!actions?.actions[trigger]) return false;
    actions.execute(trigger);
    return true;
  }

  function hasGesture(origin, trigger) {
    return Boolean(origin && actionsByTile.get(origin.closest('.widget-v2'))?.actions[trigger]);
  }

  function references(manifest) {
    const keys = new Set(manifest.gauge ? [manifest.gauge] : []);
    const texts = [manifest.template, manifest.detail];
    for (const block of manifest.blocks ?? []) {
      if (block.kind === 'weather') keys.add('weather.configured');
      if (block.kind === 'volume') keys.add('volume.percent');
      if (block.kind === 'microphone') keys.add('microphone.percent');
      if (block.kind === 'mixer') keys.add('audio.mixer');
      if (block.source) keys.add(block.source);
      texts.push(block.text, block.label);
    }
    for (const value of texts) {
      if (value) for (const match of value.matchAll(token)) keys.add(match[1]);
    }
    return [...keys];
  }

  return { make, gesture, hasGesture, references, serverGroups };
})();
