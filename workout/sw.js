// 화면 파일을 폰에 저장해 두고 바로 엽니다. 기록(Apps Script 호출)은 저장하지 않습니다.
// 화면을 고쳐 올린 뒤 VERSION 숫자를 올리면 다음다음 열 때 새 화면으로 바뀝니다.
const VERSION = 36;
const CACHE = 'workout-v' + VERSION;
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './dragon.png', './dragon3.png', './cave.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k.startsWith('workout-v') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;   // 저장된 화면을 먼저 보여 주고, 뒤에서 새 화면을 받아 둠
  }));
});

/* 저녁 알림: 서버는 신호만 보내고 문구와 그림은 여기서 정함. 같은 tag라 알림은 늘 한 개 */
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const note = await caches.open('workout-note');
    const read = async k => { const r = await note.match(k); return r ? r.text() : ''; };
    const test = Date.now() - Number(await read('test')) < 2 * 60e3;
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!test && wins.some(w => w.url.startsWith(self.registration.scope) && w.visibilityState === 'visible')) return;   // 앱을 보고 있으면 안 띄움
    await self.registration.showNotification('아직 자고 있어요, 깨우러 가요', {
      tag: 'workout-remind', renotify: true, requireInteraction: true, lang: 'ko', icon: (await read('icon')) || 'icon-192.png'
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(w => w.url.startsWith(self.registration.scope));
    return w ? w.focus() : self.clients.openWindow('./');
  }));
});
