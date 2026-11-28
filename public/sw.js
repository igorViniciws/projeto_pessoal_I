const CACHE = 'ignite-v29';
const STATIC = ['/ignite-sprite.png', '/ignite-evolution.png', '/ignite-mascot.png', '/manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(STATIC)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.url.includes('/api/')) {
    e.respondWith(fetch(e.request).catch(() => new Response(JSON.stringify({error:'offline'}), {headers:{'Content-Type':'application/json'}})));
  } else {
    // sempre rede primeiro, sem cachear HTML/CSS/JS
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
  }
});
