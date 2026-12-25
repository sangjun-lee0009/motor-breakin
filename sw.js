// 인터넷이 없어도 열리게 화면 파일을 보관 (항상 새 버전을 먼저 받는다)
const C = 'mb-fc3e3211', L = ["./", "index.html", "app.js", "motors.js", "native_web.js", "virtual_dial.js", "visit.js", "style.css", "manifest.json", "icon192.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(L)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mb-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('/ver.txt') || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
