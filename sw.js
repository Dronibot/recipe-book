// Офлайн-кеш: застосунок працює без інтернету після першого відкриття.
// Змінюй VERSION при кожному оновленні файлів, щоб телефони підтягнули нову версію.
const VERSION = 'recipe-book-v10';
const FILES = ['./', 'index.html', 'style.css', 'storage.js', 'sample-data.js', 'recipe-pack.js', 'app.js', 'firebase-config.js', 'cloud.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Спершу мережа (щоб бачити оновлення), без мережі — кеш.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Кешуємо лише файли застосунку та бібліотеки Firebase; запити до серверів Firebase не чіпаємо
  const url = new URL(e.request.url);
  if (url.origin !== location.origin && url.hostname !== 'www.gstatic.com') return;
  // Файли застосунку завжди перевіряємо на сервері (no-cache), щоб оновлення приходили одразу
  const req = url.origin === location.origin ? new Request(e.request, { cache: 'no-cache' }) : e.request;
  e.respondWith(fetch(req).then(r => {
    const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
