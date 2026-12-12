const artwork = name => new URL('./assets/' + name, import.meta.url).href;

function timedLines(texts) {
  return texts.map((text, index) => {
    const atMs = index * 3740;
    let next = atMs;
    const words = Array.from(text, (character, i) => {
      const duration = 190 + (i * 69 + index * 83) % 222;
      const word = { text: character, atMs: next, endMs: next + duration };
      next += duration;
      return word;
    });
    return { text, atMs, endMs: next, words };
  });
}

export const tracks = [
  {
    id: 'too-smart', title: '太聪明', artist: '陈绮贞', cover: artwork('groupies.jpg'),
    lyrics: timedLines(['路灯收起昨夜的光', '远处的山留住余温', '让晚风带我穿过群山', '星河在身后慢慢展开',
      '把这一刻留在窗边', '树影掠过墙边', '风吹过安静的街', '等晨光落在窗台'])
  },
  {
    id: 'faraway-signal', title: '远方的讯号', cover: artwork('cover.jpg'),
    lyrics: timedLines(['城市慢慢调低亮度', '我沿着河岸往回走', '灯塔送来一格讯号', '水面回答了几道波纹',
      '耳边的风渐渐停住', '夜班车驶过旧站台', '下一盏灯还在等我', '把路上的雨留给清晨'])
  }
];

export const samples = {
  smile: artwork('smile.gif'),
  cover: artwork('groupies.jpg')
};

export const metrics = {
  values: { 'cpu.usage': 33, 'cpu.temperature': 65, 'gpu.usage': 6, 'gpu.temperature': 52, 'gpu.power': 41,
    'gpu.fan': 34, 'gpu.clock': 2520, 'ram.used': 23, 'ram.total': 64, 'ram.usage': 36,
    'disk.used': 240, 'disk.free': 236, 'disk.total': 476, 'disk.usage': 50.4,
    'disk.read': 18454937, 'disk.write': 3921674 },
  gpuName: '示例 GPU',
  history: Array.from({ length: 60 }, (_, i) => ({ at: 2000 * i, values: {
    'cpu.usage': 33 + 12 * Math.sin(i / 4) * Math.cos(i / 9),
    'gpu.usage': 6 + 4 * Math.sin(i / 6), 'ram.usage': 36 + 2 * Math.sin(i / 8),
    'disk.usage': 50.4, 'cpu.temperature': 65 + 4 * Math.sin(i / 10), 'gpu.temperature': 52
  } }))
};

export const defaultAppearance = {
  textColor: '#ffffff', contextOpacity: 16, blur: 0, backgroundColor: '#0a0a0b',
  backgroundMode: 'album', flowSpeed: 1.5, flowBlend: 100
};

export function appearancePresets() {
  const fixed = { ...defaultAppearance, textColor: '#f8f1e8', backgroundMode: 'fixed', flowSpeed: 1, flowBlend: 0 };
  return [
    { ...fixed, contextOpacity: 30, blur: 1, backgroundColor: '#171923' },
    { ...fixed, contextOpacity: 55, blur: 1.4, backgroundColor: '#000000' },
    { ...fixed, contextOpacity: 59, blur: 2, backgroundColor: '#121226' },
    { ...defaultAppearance, backgroundColor: '#121226', flowSpeed: 1, flowBlend: 0 },
    { ...defaultAppearance, flowSpeed: 1 }
  ].map((appearance, index) => ({ id: crypto.randomUUID(), name: String(index + 1), appearance }));
}

// Only the visual preset is shared. Generate fresh IDs and use bundled widget definitions.
export async function initialLayout() {
  const names = ['disk-io', 'network', 'audio-mixer', 'volume-control', 'weather', 'pomodoro', 'clipboard'];
  const library = Object.fromEntries(await Promise.all(names.map(async name => {
    const url = new URL('./shared/examples/' + name + '-widget.json', import.meta.url);
    const response = await fetch(url);
    if (!response.ok) throw Error('Missing widget: ' + name);
    return [name, await response.json()];
  })));
  library.weather.blocks[0].transparency = 100;
  library['volume-control'].blocks[0].controlStyle = 'dial';
  library.clipboard.layout.firstPresent = true;
  const card = (type, name, size, color, [x, y, width, height], options) => ({
    id: crypto.randomUUID(), type, name, size, color, placement: { x, y, width, height }, ...options
  });
  const page = (kind, name, color, widgets = []) => ({
    id: kind === 'custom' ? crypto.randomUUID().replaceAll('-', '') : kind,
    kind, name, color, backgroundMode: kind === 'lyrics' ? 'fixed' : 'album', widgets
  });
  const pages = [
    page('lyrics', '歌词', '#171923'),
    page('photo', '相框', '#171923'),
    page('clock', '时钟', '#030303'),
    page('hardware', '', '#000000', [
      card('metric', 'CPU', 'medium', '#39dbc6', [35, 73, 178, 397], {
        metric: 'cpu.usage', typography: { title: { size: 14 }, detail: { size: 12 } }
      }),
      card('metric', 'GPU', 'small', '#afe64f', [35, 525, 178, 397], {
        metric: 'gpu.usage', typography: { title: { size: 14 }, detail: { size: 12 } }
      }),
      card('metric', '内存', 'small', '#ae9cff', [245, 73, 178, 397], {
        metric: 'ram.used', typography: { title: { size: 14 }, detail: { size: 12 } }
      }),
      card('custom', '磁盘读写', 'medium', '#c1b7fa', [461, 73, 253, 397], {
        manifest: library['disk-io'], typography: { title: { size: 15 }, body: { size: 25 } }
      }),
      card('custom', '网络速率', 'medium', '#7de8c8', [752, 73, 211, 397], {
        manifest: library.network, typography: { title: { size: 15 }, body: { size: 25 } }
      }),
      card('custom', '', 'large', '#a8cfff', [245, 525, 469, 397], {
        manifest: library['audio-mixer'], typography: { body: { size: 11 }, detail: { size: 12 } },
        elements: {
          'block-1-channel-mute': { hidden: true },
          'block-1-channel-control': { box: { x: 0, y: 407, width: 1000, height: 593 } } }
      }),
      card('custom', '音量', 'medium', '#8adfe9', [752, 525, 211, 397], {
        manifest: library['volume-control'], typography: { title: { size: 12 }, body: { size: 15 }, detail: { size: 23 } },
        elements: {
          'block-1-mute': { hidden: true },
          'block-1-control': { box: { x: 175, y: 116, width: 651, height: 769 } },
          'icon': { hidden: true, box: { x: 681, y: 423, width: 94, height: 205 } },
          'title': { box: { x: 354, y: 800, width: 148, height: 112 } },
          'block-1-readout': { box: { x: 502, y: 782, width: 176, height: 123 } }
        }
      })
    ]),
    page('custom', '', '#151621', [
      card('shortcut', '键盘快捷键', 'small', '#82d9ce', [35, 90, 191, 202], {
        keys: 'Win+Shift+S', typography: { body: { size: 13 }, detail: { size: 20 } }
      }),
      card('shortcut', '键盘快捷键', 'small', '#82d9ce', [242, 90, 191, 202], {
        keys: 'Ctrl+C', typography: { body: { size: 13 }, detail: { size: 20 } }
      }),
      card('music', '正在播放', 'small', '#bec5c4', [35, 359, 398, 568], {
        elements: { play: { box: { x: 448, y: 773, width: 103, height: 161 } },
          progress: { box: { x: 145, y: 703, width: 709, height: 31 } } }
      }),
      card('custom', '天气', 'small', '#8ed9ff', [471, 90, 476, 368], {
        manifest: library.weather,
        elements: {
          'block-1-attribution': { hidden: true },
          'block-1-illustration': { box: { x: 434, y: 157, width: 566, height: 687 } } }
      }),
      card('gif', '', 'small', '#82d9ce', [471, 526, 181, 401], {
        fit: 'cover', mediaId: 'smile'
      }),
      card('custom', '番茄钟', 'medium', '#edae87', [687, 526, 260, 401], {
        manifest: library.pomodoro
      })
    ]),
    page('custom', '', '#151621', [
      card('custom', '剪贴板历史', 'small', '#b8c9f2', [35, 65, 697, 866], {
        manifest: library.clipboard, typography: { title: { size: 20, color: '#ffffff' }, body: { size: 20 }, detail: { size: 13 } }
      })
    ])
  ];
  return { revision: 0, shortcutsEnabled: true, glassStyle: 'refraction', widgetLibrary: [], pages };
}
