// 福祉の樹：ホーム画面に追加した時に、アプリのように開くための最小限の仕組み
// 求人データ（Googleのシート）は保存せず、いつも最新を読みに行きます。
const CACHE = 'fukushinoki-shell-v1';
const SHELL = ['/', '/guide.html', '/rirekisho.html', '/icon-192.png', '/icon-512.png', '/favicon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 外部（シート・LINEなど）は触らない
  e.respondWith(fetch(e.request).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(()=>{}); return res; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});
