'use strict';

async function pair() {
  const token = location.hash.slice(1);
  if (!/^[0-9a-f]{32}$/i.test(token)) return;
  const status = document.getElementById('pair-status');
  status.textContent = '正在连接副屏…';
  try {
    const response = await fetch('/api/lan/pair', {
      method: 'POST', headers: { 'X-DeskSide-Lan': token }
    });
    if (!response.ok) throw Error('pairing rejected');
    location.replace('/');
  } catch {
    status.textContent = '配对链接已失效或连接中断，请返回 Windows 控制面板重新扫码。';
  }
}

pair();
