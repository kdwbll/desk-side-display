'use strict';

(() => {
  if (document.documentElement.dataset.demo) return;
  const banner = document.getElementById('release-update');
  const message = document.getElementById('release-update-text');
  const link = document.getElementById('release-update-link');
  const button = document.getElementById('check-update');
  const status = document.getElementById('update-status');
  if (!banner || !button || !status) return;
  let offered;
  let dismissed;

  async function check(manual = false) {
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
      if (response.status === 404 && manual) {
        status.textContent = '请在打包版中检查更新。';
        return;
      }
      if (!response.ok) throw new Error('Update request failed');
      const { available, currentVersion, failed } = await response.json();
      if (failed) throw new Error('Release lookup failed');
      if (manual) {
        status.textContent = available ? '发现新版本' : `当前版本 ${currentVersion} 已是最新`;
        dismissed = undefined;
      }
      if (!available || dismissed === available.version) {
        banner.hidden = true;
        return;
      }
      offered = available.version;
      message.textContent = '桌面副屏 ' + available.version + ' 已发布。';
      link.href = available.url;
      banner.hidden = false;
    } catch {
      if (manual) status.textContent = '暂时无法连接 GitHub，请稍后重试。';
    } finally {
      if (manual) button.disabled = false;
    }
  }

  document.getElementById('release-update-dismiss').addEventListener('click', () => {
    dismissed = offered;
    banner.hidden = true;
  });
  button.addEventListener('click', () => check(true));
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
})();
