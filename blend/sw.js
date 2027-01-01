// 화면 파일을 폰에 저장해 두고 바로 엽니다. 기록(Apps Script 호출)은 저장하지 않습니다.
// 화면을 고쳐 올린 뒤 VERSION 숫자를 올리면 다음에 열 때 새 화면으로 바뀝니다.
const VERSION = 9;
const CACHE = 'blend-v' + VERSION;
const FILES = ['./', './index.html', './manifest.json', './qr.js', './say.js', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k.startsWith('blend-v') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // 인터넷이 되면 새 화면을, 3초 안에 안 오거나 끊겨 있으면 저장된 화면을 쓴다
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(ok => setTimeout(() => ok(hit), 3000))]);
  }));
});
