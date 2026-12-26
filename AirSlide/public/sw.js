const SHELL = ['/', '/style.css', '/app.js', '/gestures.js', '/control.js', '/manifest.json', '/icon.svg', '/error.html', '/error.js', '/pdfjs/pdf.min.mjs', '/pdfjs/pdf.worker.min.mjs'];
self.addEventListener('install', e => e.waitUntil(caches.open('airslide-v1').then(c => c.addAll(SHELL)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/')) return;
  const model = u.hostname === 'storage.googleapis.com';
  if (u.origin !== location.origin && !model) return;
  const net = () => fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open('airslide-v1').then(c => c.put(e.request, copy)); } return r; });
  // Large model files: cache first. App files: network first.
  e.respondWith(model || u.pathname.startsWith('/mp/') ? caches.match(e.request).then(h => h || net()) : net().catch(() => caches.match(e.request)));
});
