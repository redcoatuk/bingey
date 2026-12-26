// Keeps a copy on the device, so the rabbit opens quickly and works without internet.
const CACHE = 'rabbit-1', BIG = ['vendor/ort.wasm.min.mjs', 'vendor/ort-wasm-simd-threaded.mjs', 'vendor/ort-wasm-simd-threaded.wasm', 'vendor/phonemizer.js', 'model/cori.onnx', 'model/cori.json'];
const PAGE = ['./', 'style.css', 'app.js', 'voice-worker.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll([...PAGE, ...BIG])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rabbit-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const keep = r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; };
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(/\/(vendor|model)\//.test(url.pathname) ? saved().then(r => r || fetch(e.request).then(keep)) : fetch(e.request).then(keep).catch(saved));
});
