'use strict';

(() => {
  if (document.documentElement.dataset.demo) return;
  const byId = id => document.getElementById(id);
  const banner = byId('release-update');
  const message = byId('release-update-text');
  const link = byId('release-update-link');
  const start = byId('release-update-install');
  const button = byId('check-update');
  const status = byId('update-status');
  const help = byId('release-update-help');
  const prompt = byId('release-update-prompt');
  const copyStatus = byId('release-update-copy-status');
  const progress = byId('release-update-progress');
  const progressText = byId('release-update-progress-text');
  let offered;
  let dismissed;
  let installed;
  let checking = false;
  let installing = false;

  function networkHelp() {
    const release = offered?.url ?? 'https://github.com/kdwbll/desk-side-display/releases';
    prompt.value = [
      '请协助更新这台 Windows 电脑上的「桌面副屏」。已安装版本：' + (installed ?? '请先确认') + '。',
      '请从官方 GitHub Releases 获取新版 Windows x64 EXE：' + release,
      '确认现有 EXE 路径和版本渠道，安卓正式版对应 DeskSideDisplay-win-x64.exe，iPhone 版对应 DeskSideDisplay-iPhone-win-x64.exe。使用同渠道新版，并用 GitHub 发行记录或随附的 SHA-256 文件核对下载内容。',
      '备份原 EXE 和原配置，退出托盘里的旧版，再把新版替换到旧 EXE 的原路径，保留文件名与桌面快捷方式。请保留程序旁的 .data、%LOCALAPPDATA%\\DeskSideDisplay\\data、歌词、相框、卡片和连接设置。',
      '启动后核对版本、布局和手机连接。若新版启动失败，恢复原 EXE。若无法操作电脑或访问 GitHub，请说明卡在哪一步，并给出我能执行的下一步。'
    ].join('\n');
    copyStatus.textContent = '';
    help.hidden = false;
    banner.hidden = false;
  }

  async function check(manual = false) {
    if (checking || installing) return;
    checking = true;
    if (manual) {
      button.disabled = true;
      status.hidden = false;
      status.textContent = '正在检查更新…';
    }
    try {
      const response = await fetch('/api/update', {
        method: manual ? 'POST' : 'GET',
        headers: manual ? { 'X-DeskSide-Control': '1' } : {},
        signal: AbortSignal.timeout(7500)
      });
      if (response.status === 404) {
        if (manual) status.textContent = '请在打包版中检查更新。';
        return;
      }
      if (!response.ok) throw new Error('Update request failed');
      const { available, currentVersion, failed } = await response.json();
      installed = currentVersion;
      if (failed) throw new Error('Release lookup failed');
      if (manual) {
        status.textContent = available ? '发现新版本' : `当前版本 ${installed} 已是最新`;
        dismissed = undefined;
      }
      if (installing) return;
      offered = available;
      help.hidden = true;
      if (!available || dismissed === available.version) {
        banner.hidden = true;
        return;
      }
      message.textContent = '桌面副屏 ' + available.version + ' 已发布。';
      link.href = available.url;
      link.hidden = false;
      start.hidden = !available.canInstall;
      banner.hidden = false;
    } catch {
      if (manual) {
        status.textContent = 'GitHub 连接超时。';
        networkHelp();
      }
    } finally {
      checking = false;
      if (!installing) button.disabled = false;
    }
  }

  async function install() {
    if (installing || checking || !offered?.canInstall) return;
    if (byId('pages-save')?.matches(':enabled') &&
        !confirm('当前布局有未保存的改动。确定现在重启更新？')) return;
    installing = true;
    start.disabled = button.disabled = true;
    help.hidden = true;
    progressText.textContent = '正在下载并校验更新…';
    progress.showModal();
    let restarting = false;
    try {
      const response = await fetch('/api/update/install', {
        method: 'POST',
        headers: { 'X-DeskSide-Control': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: offered.version }),
        signal: AbortSignal.timeout(195000)
      });
      const result = await response.json();
      if (!response.ok || result.error) {
        if (result.error === 'network') networkHelp();
        message.textContent = result.message ?? '更新下载失败。';
        return;
      }
      restarting = true;
      progressText.textContent = '校验完成，桌面副屏将自动重启。';
    } catch (error) {
      if (error.name === 'TimeoutError') networkHelp();
      message.textContent = '暂时无法完成更新，请稍后重试。';
    } finally {
      if (!restarting) {
        progress.close();
        installing = false;
        start.disabled = button.disabled = false;
      }
    }
  }

  progress.addEventListener('cancel', event => event.preventDefault());
  byId('release-update-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt.value);
      copyStatus.textContent = '已复制';
    } catch {
      prompt.select();
      copyStatus.textContent = document.execCommand('copy') ? '已复制' : '请按 Ctrl+C 复制';
    }
  });
  byId('release-update-dismiss').addEventListener('click', () => {
    dismissed = offered?.version;
    help.hidden = true;
    banner.hidden = true;
  });
  start.addEventListener('click', install);
  button.addEventListener('click', () => check(true));
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
})();
