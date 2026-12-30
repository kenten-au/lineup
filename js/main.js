import { h, icon, toast, isDesktop } from './ui.js';
import { settings } from './settings.js';
const ROUTES = [
  [/^welcome$/, () => import('./guide/welcome.js')], [/^shoot$/, () => import('./guide/shoot.js'), 'shoot'],
  [/^shot\/([\w-]+)$/, () => import('./guide/shot.js'), 'shoot'], [/^camera(?:\/([\w-]+))?$/, () => import('./camera/view.js'), 'shoot'],
  [/^moment\/([\w-]+)\/done$/, () => import('./studio/finish.js'), 'shoot'], [/^moment\/([\w-]+)$/, () => import('./guide/moment.js'), 'shoot'],
  [/^photos$/, () => import('./photos/library.js'), 'photos'], [/^photo\/([\w-]+)$/, () => import('./photos/photo.js'), 'photos'],
  [/^create$/, () => import('./studio/home.js'), 'create'], [/^create\/([\w-]+)$/, () => import('./studio/editor.js'), 'create'],
  [/^learn$/, () => import('./guide/learn.js'), 'learn'], [/^learn\/([\w-]+)$/, () => import('./guide/principle.js'), 'learn'],
  [/^settings$/, () => import('./guide/settings.js')],
];
const TABS = [['shoot', 'camera', 'Camera'], ['photos', 'images', 'Photos'], ['create', 'layout-grid', 'Create'], ['learn', 'book-open', 'Learn']];
const main = document.getElementById('main'), tabs = document.getElementById('tabs');
let cleanup = null, run = 0, first = true;
// On a phone the camera is the first thing anyone sees. Help comes when they ask for it.
const home = () => isDesktop() ? settings().welcomed ? 'create' : 'welcome' : settings().goal === 'posts' ? 'create' : 'camera';

function drawTabs(active) {
  tabs.replaceChildren(h('a', { class: 'brand', href: '#/' + home(), tabindex: '-1' }, 'Lineup'), ...TABS.map(([id, ic, name]) => h('a', { href: id === 'shoot' && !isDesktop() ? '#/camera' : '#/' + id, 'aria-current': id === active ? 'page' : null }, icon(ic), h('span', {}, name))));
}
async function route() {
  const id = ++run;
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  if (!path || (path !== 'welcome' && !settings().welcomed && isDesktop())) return location.replace('#/' + home());
  const hit = ROUTES.find(([re]) => re.test(path));
  if (!hit) return location.replace('#/' + home());
  const last = cleanup; cleanup = null; // taken first, so a quick second tap can't clean up twice
  try { await last?.(); } catch (e) { console.error(e); }
  if (id !== run) return;
  document.body.classList.remove('immersive');
  drawTabs(hit[2]);
  try {
    const mod = await hit[1]();
    if (id !== run) return;
    // Each view renders into its own element, so a slow old view can never draw over a new one.
    const root = h('div', { class: 'view' });
    main.replaceChildren(root); scrollTo(0, 0);
    const done = await mod.render(root, { id: path.match(hit[0])[1], query: new URLSearchParams(query) });
    if (id !== run) return done?.();
    cleanup = done || null;
    if (!first) main.focus({ preventScroll: true });
    first = false;
  } catch (e) {
    console.error(e);
    if (id !== run) return;
    main.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h1', {}, 'This screen didn\'t open'), h('p', {}, e.message || 'Something went wrong while loading it.'), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Reload Lineup'))));
  }
}
addEventListener('hashchange', route);
addEventListener('unhandledrejection', e => console.error(e.reason));
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    // Nobody should have to notice a message to get the new version. It switches by itself while nothing can be lost:
    // right after opening, or on coming back. In the middle of something it asks.
    const idle = () => !document.querySelector('dialog[open], .cam-thanks') && !/^#\/(create\/|moment\/|photo\/)/.test(location.hash) && !/[?&]mode=handoff/.test(location.hash);
    let touched = false, ready = null, left = 0; addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true });
    const offer = w => { if (!hadWorker) return; ready = w; if (!touched && idle()) return w.postMessage('activate'); toast('A new version is ready', { action: 'Update', onAction: () => w.postMessage('activate'), ms: 60000 }); };
    // A photo taken just before leaving may still be saving, so only after a longer break.
    document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (ready && Date.now() - left > 8000 && idle()) ready.postMessage('activate'); });
    if (reg.waiting) offer(reg.waiting);
    // A Home Screen app can stay open for days, so look for a new version when it comes back.
    let checked = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checked > 6e5) { checked = Date.now(); reg.update().catch(() => {}); } });
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
  }).catch(e => console.warn('Offline mode unavailable', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !reloading) { reloading = true; location.reload(); } });
}
