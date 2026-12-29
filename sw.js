// Offline support. After changing any app file, run: node tests/content.test.mjs --write
// That refreshes VERSION, VENDOR and FILES below, so people get the new version.
const VERSION = 'b84621c60c';
const VENDOR = '25618362dd';
/* files:start */
const FILES = [
  'assets/fonts/archivo.woff2',
  'assets/icons/icon-180.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon.svg',
  'css/base.css',
  'css/camera.css',
  'css/guide.css',
  'css/photos.css',
  'css/studio.css',
  'index.html',
  'js/camera/coach.js',
  'js/camera/motion.js',
  'js/camera/problems.js',
  'js/camera/session.js',
  'js/camera/track.js',
  'js/camera/view.js',
  'js/data/principles.js',
  'js/data/refs.js',
  'js/data/styles.js',
  'js/guide/common.js',
  'js/guide/learn.js',
  'js/guide/pencil.js',
  'js/guide/principle.js',
  'js/guide/scenes.js',
  'js/guide/settings.js',
  'js/guide/shoot.js',
  'js/guide/shot.js',
  'js/guide/welcome.js',
  'js/icons.js',
  'js/images.js',
  'js/main.js',
  'js/overlays.js',
  'js/photos/critique.js',
  'js/photos/crop.js',
  'js/photos/geometry.js',
  'js/photos/library.js',
  'js/photos/photo.js',
  'js/photos/shared.js',
  'js/settings.js',
  'js/store.js',
  'js/studio/export.js',
  'js/studio/home.js',
  'js/studio/render.js',
  'js/studio/suggest.js',
  'js/studio/templates.js',
  'js/ui.js',
  'js/vision.js',
  'manifest.webmanifest',
];
/* files:end */
const SHELL = 'lineup-shell-' + VERSION, BIG = 'lineup-vendor-' + VENDOR;
const url = p => new URL(p, self.registration.scope).href;
const HOME = () => url('index.html');
// Example photos and icons are nice to have: the app draws a stand-in, so one missing file must not stop the install.
const optional = p => /^assets\//.test(p) || p === 'manifest.webmanifest';
const good = r => r && r.status === 200 && r.type === 'basic' && !r.redirected;

async function save(cache, p) {
  const r = await fetch(new Request(url(p), { cache: 'reload' }));
  if (!good(r)) throw new Error('Could not load ' + p);
  await cache.put(url(p), r);
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  await Promise.all(FILES.map(p => optional(p) ? save(cache, p).catch(err => console.warn(err.message)) : save(cache, p)));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Other apps can share this origin on GitHub Pages, so only touch caches that belong to Lineup.
  for (const k of await caches.keys()) if (k.startsWith('lineup-') && k !== SHELL && k !== BIG) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

async function put(name, req, res) { try { await (await caches.open(name)).put(req, res); } catch { /* storage full: carry on without it */ } }
async function page(e) {
  const cache = await caches.open(SHELL), kept = await cache.match(HOME());
  const net = fetch(e.request).then(async r => { if (good(r)) await put(SHELL, HOME(), r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  if (!kept) return net;
  // A weak signal shouldn't leave a blank screen: use the saved page after 4 seconds.
  const slow = new Promise(res => setTimeout(() => res(kept), 4000));
  return Promise.race([net.then(r => r.ok ? r : kept, () => kept), slow]);
}
async function file(e, name) {
  const key = e.request.url.split(/[?#]/)[0], cache = await caches.open(name), hit = await cache.match(key);
  if (hit) return hit;
  const r = await fetch(e.request);
  if (good(r)) e.waitUntil(put(name, key, r.clone()));
  return r;
}
self.addEventListener('fetch', e => {
  const u = e.request.url, scope = self.registration.scope;
  if (e.request.method !== 'GET' || !u.startsWith(scope) || e.request.headers.has('range')) return;
  const path = u.slice(scope.length).split(/[?#]/)[0];
  if (path === 'sw.js') return;
  if (path === '' || path === 'index.html') e.respondWith(page(e));
  else e.respondWith(file(e, path.startsWith('vendor/') ? BIG : SHELL));
});
