# 桌面副屏 · Desk Side Display

把闲置手机横放在显示器下方，听歌时看逐字歌词，工作时调应用音量、开番茄钟、查剪贴板。安卓支持 USB 和无线连接，iPhone 可通过同一局域网扫码连接。

[下载安卓版 · Windows x64](https://github.com/kdwbll/desk-side-display/releases/latest) · [下载 iPhone 预览版 · Windows x64](https://github.com/kdwbll/desk-side-display/releases/tag/v0.5.0-iphone.1) · [在线体验](https://kdwbll.github.io/desk-side-display/) · [使用说明](使用说明.md) · [参与贡献](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

[![横放的手机展示《太聪明》专辑流光、天气、快捷键、GIF 和番茄钟](docs/screenshots/native-desk.png)](https://kdwbll.github.io/desk-side-display/)

**[在线体验](https://kdwbll.github.io/desk-side-display/)** 使用一套实际手机布局，共 6 页、14 张卡片。先看《太聪明》封面提取的蓝灰色流光，再向左滑到第 4 页试试混音器和音量旋钮，第 5 页可操作播放器和番茄钟。想改布局，打开下方「界面与小组件」，拖动卡片后点击「保存界面」。

网页演示静音，使用原创示例歌词和模拟数据。调整音量、按快捷键或点剪贴板只会影响本次体验。下载安装后，副屏跟随自己的音乐和设置，升级会保留已有布局。

## 手机上能看到什么

![《太聪明》专辑封面与示例歌词的逐字高亮](docs/screenshots/native-lyrics-2cccc605.png)

**逐字歌词与专辑流光**。背景从封面提取主色，让色块沿平滑的随机路径移动。高亮用柔和的灰白渐变扫过正在唱的字。每行提前 0.1 秒开始切换，逐字高亮继续跟随校准后的时间戳。上下文延伸到屏幕边缘，透明度和模糊度可调。

| 全屏时钟预设 | 全屏相框预设 |
| --- | --- |
| ![时钟模式，横屏中央显示当前时间和日期](docs/screenshots/native-clock-046200c8.png) | ![相框模式，在蓝灰流光上播放黄色表情 GIF](docs/screenshots/native-photo-ef387d5b.png) |

时钟和相框可在控制面板按需添加。每个页面都可单独开启专辑流光。

![横屏卡片页包含两张快捷键卡片、音乐播放器、天气、GIF 和番茄钟](docs/screenshots/native-cards-d7cfd2c4.png)

**自定义卡片**。手机左右滑动切页，每页最多 8 张卡片，总计最多 10 页。可添加天气、音乐、快捷键、便签、时钟、图片和 GIF 等卡片。启用相应权限后，点击便签可在 Windows 桌面新建并打开 TXT，点击快捷键卡片可发送预设的按键。切回页面时，天气和剪贴板会直接显示上次的内容，再按各自的间隔刷新。

| 硬件监控 | 剪贴板历史 |
| --- | --- |
| ![三个硬件仪表、磁盘读写、网络速率、应用混音器和音量旋钮](docs/screenshots/native-hardware-c570c12f.png) | ![流光背景上的独立剪贴板页面，卡片四边等距，列表显示示例文本](docs/screenshots/native-clipboard-5a651edf.png) |

硬件监控可显示 Windows 的实时读数。剪贴板历史支持文本、图片和文件名，启用组件动作后可点选条目粘贴到 Windows。截图中的天气、硬件读数和剪贴板均为模拟数据。

## Native 控制台 · v0.5.0

Windows 控制台已改用顶部导航，右上角可切换深浅主题。点「编辑布局」进入工作区，在预览中点选卡片即可展开对应的组件设置。窗口较窄时，设置会移到预览下方。

![Windows Native 控制台的顶部导航、页面顺序、横屏预览和小组件编辑区](docs/screenshots/native-panel-e52c8e2d.png)

- **界面与小组件**把页面顺序和横屏预览放在同一区域。可直接拖动、缩放和吸附对齐卡片，或输入像素宽高，保存后同步到手机。
- **组件数据源与权限**用于设置天气地点，启用便签等组件动作，以及配置剪贴板历史、窗口信息和自定义数据源。也可使用 AI 生成可导入的 JSON 组件。 [小组件规范](docs/widget-api.md)
- **歌词外观**支持实时预览歌词颜色、上下文不透明度、模糊度、流光速度和色块过渡，最多保存 10 组预设。
- **音乐播放**可在 Apple Music 和网易云音乐之间选择。只有一款在播放时可自动跟随，两款都在播放时提示选源。手机歌词、封面和播放按钮都跟随所选来源。
- **歌词进度**优先使用播放器上报的时间轴。网易云只提供曲目信息时，可按匹配到的总时长估算进度。需要网易云实时时间轴时，可使用 BetterNCM + InfLink-rs。 [播放源与歌词说明](使用说明.md#播放源与歌词)

![音乐播放页展示播放进度、切歌按钮、播放源和歌词校准](docs/screenshots/native-music.png)

![歌词外观实时预览及流光速度、色块过渡和外观预设](docs/screenshots/native-appearance.png)

## 快速开始

1. 从 [GitHub Releases](https://github.com/kdwbll/desk-side-display/releases/latest) 下载 `DeskSideDisplay-win-x64.exe`，双击打开 Windows 控制台。EXE 已内置 .NET，无需解压。缺少 WebView2 时，控制台会提供 [微软官方下载入口](https://developer.microsoft.com/microsoft-edge/webview2/#download)。
2. 首次使用时，若面板提示缺少 Android USB 工具，阅读协议后点击「同意协议并下载」。手机开启 USB 调试，用数据线连上电脑，并在手机弹窗点「允许」。
3. USB 连接后副屏会尝试自动打开手机浏览器。把手机横放，轻点画面进入全屏。若浏览器没有自动打开，在手机访问 `http://127.0.0.1:8765/`。
4. 日常使用双击 EXE，再插上已授权的手机即可。电脑播放 Apple Music 或网易云音乐时可显示同步歌词，平时可切换时钟、相框或小组件页面。

首次配置、歌词匹配和排查步骤见[详细使用说明](使用说明.md)。

手机支持 Android 无线调试时，可在 Windows 控制面板的「手机显示 → 通过 Wi-Fi 连接」配对，之后通过同一局域网使用副屏。 [无线连接步骤](使用说明.md#通过-wi-fi-连接)

关闭控制台窗口后，副屏在系统托盘继续运行。双击托盘图标可恢复窗口，右键可检查更新或退出。点击控制台右上角的「设置与更新」，再点「检查更新」即可手动查询。

支持自动更新的版本发现新版后，可在控制台点「开始更新」。程序会从 GitHub 下载同渠道的 Windows EXE，校验后重启，继续使用原有界面、卡片和连接设置。下载失败时可复制控制台里的 AI 更新提示词。

iPhone 可使用独立的 Windows 发布包，在同一局域网扫码后用 Safari 显示副屏。 [iPhone 配对步骤](使用说明.md#iphone-扫码连接)

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `DeskSideDisplay.csproj` | .NET 9 项目和构建配置 |
| `Program.cs` | Windows 服务入口、页面路由和本机接口 |
| `Services/Media/` | 读取 Windows 播放会话，在 Apple Music 和网易云音乐之间选源并控制播放 |
| `Services/Lyrics/` | 歌词匹配、时间轴解析、导入和校准 |
| `Services/Display/` | 硬件指标、剪贴板历史、快捷键与便签动作 |
| `Services/Settings/` | 界面布局、相框、卡片媒体、外观和预设的保存 |
| `Services/Usb/` | Android 设备识别与 USB 端口转发 |
| `wwwroot/control/` | Windows 控制面板 |
| `wwwroot/display/` | Android 横屏显示页 |
| `wwwroot/shared/` | 两个页面共用的组件、布局和歌词样式 |
| `docs/screenshots/` | 手机实拍与控制面板的演示截图 |
| `demo/` | GitHub Pages 在线体验和静态构建脚本 |

EXE 默认把本机数据和下载的 USB 工具保存在 `%LOCALAPPDATA%\DeskSideDisplay`。源码版使用仓库内的 `.data/` 和 `.tools/`，这两个目录由 Git 忽略。

## 许可与贡献

项目采用 [MIT 许可证](LICENSE)。欢迎 Fork、修改并提交 Pull Request。第三方依赖的版权声明、许可证以及参考项目列在[第三方声明](THIRD-PARTY-NOTICES.md)中。贡献流程见[参与贡献](CONTRIBUTING.md)。
