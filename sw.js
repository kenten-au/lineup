// Offline support. After changing any app file, run: node tests/content.test.mjs --write
// That refreshes VERSION, VENDOR and FILES below, so people get the new version.
const VERSION = '57756ee711';
const VENDOR = 'c1b92e32cc';
/* files:start */
const FILES = [
  'assets/fonts/archivo.woff2',
  'assets/icons/icon-180.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon.svg',
  'assets/ref/architecture-leading.jpg',
  'assets/ref/architecture-spiral.jpg',
  'assets/ref/architecture-thirds.jpg',
  'assets/ref/architecture.jpg',
  'assets/ref/closeup-phi.jpg',
  'assets/ref/closeup-thirds.jpg',
  'assets/ref/closeup.jpg',
  'assets/ref/cooking-centre.jpg',
  'assets/ref/cooking.jpg',
  'assets/ref/dinner-centre.jpg',
  'assets/ref/dinner-thirds.jpg',
  'assets/ref/dinner.jpg',
  'assets/ref/drama-centre.jpg',
  'assets/ref/drama-frame.jpg',
  'assets/ref/drama-thirds.jpg',
  'assets/ref/drama-triangle.jpg',
  'assets/ref/drinks-thirds.jpg',
  'assets/ref/drinks.jpg',
  'assets/ref/food-layers.jpg',
  'assets/ref/food-thirds.jpg',
  'assets/ref/food-triangle.jpg',
  'assets/ref/food.jpg',
  'assets/ref/foreground.jpg',
  'assets/ref/framing.jpg',
  'assets/ref/full-body-centre.jpg',
  'assets/ref/full-body-thirds.jpg',
  'assets/ref/full-body.jpg',
  'assets/ref/golden-spiral.jpg',
  'assets/ref/group-centre.jpg',
  'assets/ref/group-thirds.jpg',
  'assets/ref/group.jpg',
  'assets/ref/landmark-frame.jpg',
  'assets/ref/landmark-layers.jpg',
  'assets/ref/landmark-phi.jpg',
  'assets/ref/landmark.jpg',
  'assets/ref/landscape-layers.jpg',
  'assets/ref/landscape-leading.jpg',
  'assets/ref/landscape-phi.jpg',
  'assets/ref/landscape-spiral.jpg',
  'assets/ref/landscape-symmetry.jpg',
  'assets/ref/landscape.jpg',
  'assets/ref/leading-lines.jpg',
  'assets/ref/negative-space.jpg',
  'assets/ref/night-symmetry.jpg',
  'assets/ref/night-thirds.jpg',
  'assets/ref/night.jpg',
  'assets/ref/pet-centre.jpg',
  'assets/ref/pet-frame.jpg',
  'assets/ref/pet-portrait.jpg',
  'assets/ref/pet-thirds.jpg',
  'assets/ref/pet.jpg',
  'assets/ref/portrait-centre.jpg',
  'assets/ref/portrait-frame.jpg',
  'assets/ref/portrait-spiral.jpg',
  'assets/ref/portrait-thirds.jpg',
  'assets/ref/portrait.jpg',
  'assets/ref/product-symmetry.jpg',
  'assets/ref/product-thirds.jpg',
  'assets/ref/product.jpg',
  'assets/ref/refs.json',
  'assets/ref/selfie-group.jpg',
  'assets/ref/selfie.jpg',
  'assets/ref/silhouette.jpg',
  'assets/ref/street-leading.jpg',
  'assets/ref/street.jpg',
  'assets/ref/table-thirds.jpg',
  'assets/ref/table-triangle.jpg',
  'assets/ref/table.jpg',
  'css/base.css',
  'css/camera.css',
  'css/guide.css',
  'css/photos.css',
  'css/studio.css',
  'index.html',
  'js/camera/auto.js',
  'js/camera/coach.js',
  'js/camera/guess.js',
  'js/camera/menus.js',
  'js/camera/motion.js',
  'js/camera/problems.js',
  'js/camera/scene-weights.js',
  'js/camera/session.js',
  'js/camera/signs-view.js',
  'js/camera/signs.js',
  'js/camera/track.js',
  'js/camera/view.js',
  'js/camera/zoom.js',
  'js/data/moments.js',
  'js/data/principles.js',
  'js/data/refs.js',
  'js/data/styles.js',
  'js/guide/common.js',
  'js/guide/learn.js',
  'js/guide/moment.js',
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
  'js/photos/develop-gl.js',
  'js/photos/develop-render.js',
  'js/photos/develop.js',
  'js/photos/exif.js',
  'js/photos/geometry.js',
  'js/photos/library.js',
  'js/photos/looks.js',
  'js/photos/people.js',
  'js/photos/photo.js',
  'js/photos/shared.js',
  'js/settings.js',
  'js/store.js',
  'js/studio/editor.js',
  'js/studio/export.js',
  'js/studio/finish.js',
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
// The saved page, always with the scripts it was installed with. A newer page on top of older scripts could break.
// New versions arrive through a new sw.js, which the browser checks on every visit.
async function page(e) {
  const cache = await caches.open(SHELL), kept = await cache.match(HOME());
  return kept || fetch(e.request);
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
