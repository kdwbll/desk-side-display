'use strict';
(() => {
  const find = selector => document.querySelector(selector);
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    return element;
  };
  const paths = {
    moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
    sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10 M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
    mixer: 'M5 3v9m0 4v5M12 3v3m0 4v11M19 3v12m0 4v2M3 14h4M10 8h4M17 17h4',
    volume: 'M3 9H7L12 5V19L7 15H3Z M16 9q3 3 0 6M19 6q6 6 0 12',
    metric: 'M3 17a10 10 0 1 1 18 0M12 14l5-6M6 18h12',
    shortcut: 'M7 9H5a2 2 0 1 1 2-2v10a2 2 0 1 1-2-2h14a2 2 0 1 1-2 2V7a2 2 0 1 1 2 2Z',
    weather: 'M6 18a4 4 0 1 1 1-8 6 6 0 0 1 11 1 3.5 3.5 0 1 1 0 7Z',
    history: 'M8 5H5v16h14V5h-3M8 3h8v4H8zM8 12h8M8 16h6',
    arrow: 'M4 12h16M14 6l6 6-6 6',
    display: 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3Z M18 10v4',
    pages: 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
    appearance: 'M4 5h16M4 12h10M4 19h6 M18 11v8m-4 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M18 11l3 1',
    music: 'M9 17V6l11-3v12 M9 17a3.5 3 0 1 1-7 0a3.5 3 0 1 1 7 0 M20 15a3.5 3 0 1 1-7 0a3.5 3 0 1 1 7 0',
    plus: 'M5 12h14M12 5v14',
    save: 'M4 12l5 5L20 6',
    options: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    close: 'M6 6l12 12M6 18L18 6',
    clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 7v5l3 2',
    photo: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2 M3 16l5-5 4 4 3-3 6 6 M15 8h.2',
    hardware: 'M2 12h5l3-8 4 16 3-8h5',
    auto: 'M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5 M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    play: 'M7 4l12 8-12 8z',
    pause: 'M8 5v14m8-14v14',
    previous: 'M5 5v14M19 5L8 12l11 7z',
    next: 'M19 5v14M5 5l11 7-11 7z',
    refresh: 'M20 10a8 8 0 1 0-1 7 M20 4v6h-6',
    wifi: 'M2 9q10-9 20 0M5 13q7-6.5 14 0M8.5 16.5q3.5-3.5 7 0M12 20h.01',
    scan: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M3 12h18',
    edit: 'M4 16L16 4l4 4L8 20H4zM13 7l4 4'
  };
  const icon = name => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name] || paths.pages);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('glyph');
    svg.append(path);
    return svg;
  };
  const main = find('main');
  const header = find('.console-header');
  const rail = find('.console-rail');
  const nav = find('.console-rail nav');
  const tools = find('.console-tools');
  const options = make('button','studio-options');
  options.title = '设置与更新';
  options.setAttribute('aria-label', options.title);
  options.append(icon('options'));
  const drawer = make('dialog','studio-dialog');
  const close = make('button','studio-close');
  close.setAttribute('aria-label','关闭设置');
  close.append(icon('close'));
  close.onclick = () => drawer.close();
  options.onclick = () => drawer.showModal();
  drawer.append(close, make('h3','','设置与更新'),find('#check-update'),find('#update-status'),
    find('#adb-phone-address'),find('#usb-setup'));
  drawer.append(find('.project-star'));
  main.append(drawer);
  const theme = make('button','native-theme');
  const system = matchMedia('(prefers-color-scheme:dark)');
  function setTheme() {
    const dark = (localStorage.getItem('panel-theme') || (system.matches?'dark':'light'))==='dark';
    document.documentElement.dataset.nativeTheme=dark?'dark':'light';
    theme.replaceChildren(icon(dark?'sun':'moon'));
    theme.title=dark?'切换浅色控制台':'切换深色控制台';
    theme.setAttribute('aria-label',theme.title);
  }
  theme.onclick=()=>{
    localStorage.setItem('panel-theme', document.documentElement.dataset.nativeTheme==='dark'?'light':'dark');
    setTheme();
  };
  system.addEventListener('change',setTheme);
  setTheme();
  tools.append(theme, options);
  find('.screen-mark').replaceWith(icon('display'));
  find('.console-brand').append(find('#usb'));
  header.insertBefore(rail,tools);
  const tabs = [...nav.querySelectorAll('a')];
  for (const link of tabs) link.querySelector('img').replaceWith(icon(link.hash.slice(1)));
  const views = tabs.map(link => find(link.hash));
  function navigate() {
    const active = tabs.find(tab => tab.hash === location.hash) || tabs[0];
    main.dataset.view=active.hash.slice(1);
    nav.style.setProperty('--tab',tabs.indexOf(active));
    for (const section of views) section.hidden = section.id !== active.hash.slice(1);
    for (const tab of tabs) {
      if (tab === active) tab.setAttribute('aria-current','location');
      else tab.removeAttribute('aria-current');
    }
    window.scrollTo(0,0);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  window.addEventListener('hashchange',navigate);
  navigate();

  const pageHeading = make('div','view-heading');
  const pages = find('#pages');
  const toolbar = find('.page-toolbar');
  const sequence = find('.page-sequence');
  const add = find('#page-add');
  add.prepend(icon('plus'));
  find('#pages-save').prepend(icon('save'));
  const presets = make('div','studio-presets');
  presets.append(find('#page-preset'),find('#page-add-preset'));
  sequence.querySelector('h3').append(find('#page-count'));
  sequence.append(add,presets);
  pageHeading.append(find('#pages-heading'),find('#pages-status'),toolbar);
  pages.prepend(pageHeading);
  const advanced = make('div','advanced');
  advanced.append(find('#widget-import'),find('#widget-sources'),find('.shortcut-permission'),find('.page-save'));
  find('#page-editor').append(advanced);
  function renderOrderIcons() {
    for (const row of find('#page-order').children) {
      const button = row.firstElementChild;
      const kind = button.dataset.kind;
      button.prepend(icon(kind === 'lyrics' ? 'appearance' : kind));
      const count = Number(button.dataset.count);
      if (count) button.append(make('small','',count + ' 个组件'));
      for (const arrow of row.querySelectorAll('.move-page')) {
        arrow.title = arrow.getAttribute('aria-label');
        arrow.replaceChildren(icon(arrow.textContent === '↑' ? 'up' : 'down'));
      }
    }
  }
  new MutationObserver(renderOrderIcons).observe(find('#page-order'),{childList:true});
  renderOrderIcons();
  const detail = find('#page-detail');
  const decorateEditors=()=>{
    for(const editor of detail.querySelectorAll('.page-widget-editor')) {
      const summary=editor.querySelector('summary');
      if(summary && !summary.querySelector('.glyph')) summary.prepend(icon(editor.dataset.kind));
    }
  };
  new MutationObserver(decorateEditors).observe(detail,{childList:true});
  decorateEditors();
  detail.addEventListener('click', event => {
    const frame = event.target.closest('.widget-placed[data-widget-id]');
    if (!frame || event.target.closest('.layout-handle,.widget-element-outline')) return;
    const editor = [...detail.querySelectorAll('.page-widget-editor')].find(box => box.dataset.widget === frame.dataset.widgetId);
    if (editor && !editor.open) {
      for (const other of detail.querySelectorAll('.page-widget-editor[open]')) other.open = false;
      editor.open = true;
      const inspector = editor.parentElement;
      if (inspector.scrollHeight > inspector.clientHeight) {
        const top=editor.getBoundingClientRect().top - inspector.getBoundingClientRect().top;
        if(top<0 || top>inspector.clientHeight*.32) inspector.scrollTop+=top-14;
      }
    }
  });
  const display = find('#display');
  const horizon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  horizon.setAttribute('viewBox','0 0 1440 182');
  horizon.setAttribute('preserveAspectRatio','none');
  horizon.setAttribute('aria-hidden','true');
  horizon.classList.add('native-horizon');
  horizon.innerHTML=`<defs><linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="currentColor" stop-opacity=".45"/><stop offset=".88" stop-color="currentColor" stop-opacity="0"/>
  </linearGradient></defs>
  <path fill="url(#haze)" d="M0 82Q88 70 125 73T292 68T478 71Q612 72 736 53T895 46T1050 26Q1120 7 1200 29T1335 37T1440 28V182H0Z"/>
  <path fill="url(#haze)" d="M0 58Q88 57 166 71T398 81T637 64Q732 61 851 71T1072 57T1263 62Q1334 71 1440 52V182H0Z"/>`;
  document.body.prepend(horizon);
  const connections = make('div','connections');
  connections.append(find('#adb-setup'),find('#usb-setup-message'),find('#wireless-setup'),find('#lan-display'));
  const hero=make('div','native-hero');
  const figure=make('div','native-figure');
  const subtitle=make('a','native-edit','编辑布局');
  subtitle.href='#pages';
  subtitle.append(icon('arrow'));
  hero.append(find('#display-heading'),figure,subtitle);
  display.prepend(hero);
  const updateFigure=()=>{
    const buttons=[...document.querySelectorAll('#page-order .select-page')];
    const totals=[buttons.length,buttons.reduce((total,b)=>total+Number(b.dataset.count),0)];
    figure.replaceChildren();
    for(const [i,unit] of ['页','个组件'].entries()){
      const value=make('span','',buttons.length?String(totals[i]):'—');
      figure.append(value,make('small','',unit));
    }
  };
  new MutationObserver(updateFigure).observe(find('#page-order'),{childList:true});
  updateFigure();
  const groups=make('div','native-groups');
  const idleGroup=make('div','idle-group');
  const deviceGroup=make('div','device-group');
  const idleRow=find('#display .display-controls > .actions');
  const wallpaper=idleRow.querySelector('.file-picker');
  const imageRow=make('div','photo-row');
  imageRow.append(icon('photo'),make('span','','相框'),wallpaper);
  idleRow.prepend(icon('clock'));
  const list=make('div','idle-rows');
  list.append(idleRow,imageRow);
  idleGroup.append(make('h3','','待机与相框'),list);
  deviceGroup.append(make('h3','','连接设备'),connections);
  groups.append(idleGroup,deviceGroup);
  display.append(groups);
  find('#wireless-setup summary').prepend(icon('wifi'));
  find('#lan-display summary').prepend(icon('scan'));
  const modeLabel=make('h3','','显示模式');
  find('#display .modes').before(modeLabel);
  for (const button of display.querySelectorAll('[data-mode]')) {
    const type=button.dataset.mode;
    const mark=icon('save');
    mark.classList.add('mode-check');
    button.prepend(icon(type==='lyrics'?'appearance':type));
    button.append(mark);
  }
  const presetsBlock=find('#appearance-presets');
  const presetShell=make('div','presets-shell');
  presetsBlock.before(presetShell);
  presetShell.append(presetsBlock);
  const timingGroup=make('div','timing-group');
  const timing=find('#music .timing.actions');
  timing.before(timingGroup);
  timingGroup.append(timing,find('#lyric-defaults'));
  const track = find('.playback-track');
  const controls = find('#music [data-playback]').parentElement;
  const artwork = make('div','studio-art');
  artwork.append(icon('music'),find('#control-cover'));
  track.prepend(artwork);
  track.lastElementChild.append(controls);
  const player = make('div','studio-player');
  player.append(track,find('.playback-source'));
  find('#music-heading').after(player);
  const progress = make('progress','studio-time');
  progress.setAttribute('aria-label','歌曲进度');
  track.lastElementChild.insertBefore(progress,controls);
  // Keep the accessible label out of the icon's layout, including after playback polling.
  for (const button of controls.querySelectorAll('button[data-playback]')) {
    button.setAttribute('aria-label', button.textContent);
    button.replaceChildren(icon(button.dataset.playback === 'toggle' ? 'play' : button.dataset.playback));
  }
  function updatePlayer() {
    const toggle = controls.querySelector('[data-playback="toggle"]');
    const label = state?.playing ? '暂停' : '播放';
    if (toggle.getAttribute('aria-label') !== label || !toggle.querySelector('svg')) {
      toggle.setAttribute('aria-label',label);
      toggle.replaceChildren(icon(state?.playing ? 'pause' : 'play'));
    }
    progress.hidden = !state?.durationMs || state.positionMs == null;
    if (!progress.hidden) {
      progress.max = state.durationMs;
      progress.value = state.positionMs;
    }
  }
  document.addEventListener('playback-cover', () => queueMicrotask(updatePlayer));
  updatePlayer();
  timingGroup.before(make('h3','','歌词校准'));
  find('#appearance .appearance-editor > div').classList.add('studio-lyric-scene');
  const banner = find('#release-update');
  // The tray invokes this button directly, including while the settings dialog is closed.
  find('#check-update').addEventListener('click', () => {
    if (!drawer.open) drawer.showModal();
  });
  new MutationObserver(() => {
    if (!banner.hidden && drawer.open) {
      drawer.close();
      window.scrollTo(0, 0);
    }
  }).observe(banner, { attributes: true, attributeFilter: ['hidden'] });
})();
