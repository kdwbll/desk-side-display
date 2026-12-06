'use strict';

(() => {
  const banner = document.getElementById('release-update');
  const message = document.getElementById('release-update-text');
  const link = document.getElementById('release-update-link');
  let offered;
  let dismissed;

  async function check() {
    try {
      const response = await fetch('/api/update', { signal: AbortSignal.timeout(7500) });
      if (!response.ok) return;
      const { available } = await response.json();
      if (!available || dismissed === available.version) return;
      offered = available.version;
      message.textContent = '桌面副屏 ' + available.version + ' 已发布。';
      link.href = available.url;
      banner.hidden = false;
    } catch {
      // Update checks should not interrupt the display if GitHub is unavailable.
    }
  }

  document.getElementById('release-update-dismiss').addEventListener('click', () => {
    dismissed = offered;
    banner.hidden = true;
  });
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
})();
