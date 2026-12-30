// #/photos: every print by day. ?pick=1 opens in select mode.
import { h, icon, iconBtn, toast, go, pickImages, plural } from '../ui.js';
import { listPhotos, addPhoto, current, takenTime, isQuotaError } from '../store.js';
import { saveFiles } from '../images.js';
import { styleById } from '../data/styles.js';
import { needsSaving, fileFor, deleteWithUndo, markSaved, backupSheet, openError, explain } from './shared.js';
import { shootHome } from '../guide/common.js';
const HIDE = 'lineup.saveNotice';
let filter = 'all', scroll = 0; // kept while the app is open, so coming back lands in the same place

export async function render(root, { query }) {
  let photos = await listPhotos(), picking = query.get('pick') === '1', picked = [], importing = false, timer = 0, dead = false, files = null;
  const urls = new Map(), cells = new Map(), keyOf = p => p.id + (p.edited ? '-' + p.edited.thumb.size : '');
  // Thumbs only get a URL when they are near the screen.
  const io = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { io.unobserve(e.target); const { id } = e.target.dataset, p = photos.find(x => x.id === id); if (p) paint(e.target.querySelector('img'), p); } }, { rootMargin: '600px' });
  function paint(img, p) { const k = keyOf(p); if (!urls.has(k)) urls.set(k, URL.createObjectURL(current(p).thumb)); img.src = urls.get(k); }

  const head = h('header', { class: 'page-head' }), notice = h('div'), chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }), work = h('div', { 'aria-live': 'polite' }), grid = h('div'), bar = h('div', { class: 'ph-bar', role: 'group', 'aria-label': 'Selected photos', hidden: true });
  const page = h('div', { class: 'page ph-page' }, head, notice, work, chips, grid), drop = h('div', { class: 'ph-drop', hidden: true }, h('p', {}, 'Drop to import'));
  root.append(page, bar, drop);

  const tests = { all: () => true, fav: p => p.favorite, unsaved: needsSaving };
  const shown = () => photos.filter(tests[filter] || (p => p.styleId === filter));
  function drawHead() {
    head.replaceChildren(h('h1', { 'aria-live': 'polite' }, picking ? (picked.length ? plural(picked.length, 'photo') + ' selected' : 'Choose photos') : 'Photos'),
      ...(photos.length ? [h('button', { type: 'button', class: 'btn plain', onclick: () => setPicking(!picking) }, picking ? 'Cancel' : 'Select')] : []),
      ...(!picking && photos.length ? [h('button', { type: 'button', class: 'btn ph-import', 'aria-label': 'Import photos', disabled: importing, onclick: choose }, icon('image-plus'), h('span', {}, 'Import'))] : []));
  }
  function drawNotice() {
    const n = photos.filter(needsSaving).length;
    let hidden = 0; try { hidden = +localStorage.getItem(HIDE) || 0; } catch { /* private mode */ }
    if (!n || picking || Date.now() - hidden < 6048e5) return notice.replaceChildren();
    notice.replaceChildren(h('aside', { class: 'ph-notice', 'aria-label': 'Save your keepers' }, icon('info'),
      h('div', {}, h('p', {}, h('strong', {}, `${plural(n, 'photo')} ${n === 1 ? 'is' : 'are'} only in Lineup. `), 'Your browser can clear them if space runs low or you don\'t open Lineup for a week or more, so save the ones you want to keep.'),
        h('div', { class: 'ph-links' }, h('button', { type: 'button', class: 'ph-link', onclick: () => backupSheet(photos) }, n === 1 ? 'Save it' : 'Save all'),
          n > 1 ? h('button', { type: 'button', class: 'ph-link', onclick: () => { filter = 'unsaved'; setPicking(true); } }, 'Choose which to save') : null)),
      iconBtn('x', 'Hide for a week', () => { try { localStorage.setItem(HIDE, Date.now()); } catch { /* fine */ } notice.replaceChildren(); })));
  }
  function drawChips() {
    const styles = [...new Set(photos.map(p => p.styleId).filter(Boolean))].map(styleById).filter(Boolean);
    if (filter !== 'all' && !shown().length && !(filter in tests)) filter = 'all';
    const list = [['all', 'All'], ['fav', 'Favourites'], ['unsaved', 'Not saved yet'], ...styles.map(s => [s.id, s.name])];
    chips.hidden = !photos.length;
    chips.replaceChildren(...list.map(([id, name]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(filter === id), onclick: () => { filter = id; draw(); } }, name)));
  }
  function cell(p) {
    const s = styleById(p.styleId), time = new Date(takenTime(p)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const name = `${s?.name || 'Photo'}, ${time}${p.favorite ? ', favourite' : ''}${needsSaving(p) ? ', not saved to phone yet' : ''}`;
    const c = h('a', { class: 'ph-cell', href: '#/photo/' + p.id, dataset: { id: p.id }, 'aria-label': name, onclick: e => { scroll = scrollY; if (picking) { e.preventDefault(); toggle(p.id); } }, onkeydown: e => { if (picking && e.key === ' ') { e.preventDefault(); toggle(p.id); } } },
      h('span', { class: 'print' }, h('img', { alt: '', decoding: 'async', draggable: 'false' })),
      p.favorite ? h('span', { class: 'ph-fav' }, icon('heart')) : null, needsSaving(p) ? h('span', { class: 'ph-dot', title: 'Not saved to phone yet' }, icon('smartphone')) : null, h('span', { class: 'ph-num' }));
    const img = c.querySelector('img'); if (urls.has(keyOf(p))) paint(img, p); else io.observe(c);
    cells.set(p.id, c); return c;
  }
  function drawGrid() {
    io.disconnect(); cells.clear();
    if (!photos.length) return grid.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, 'No photos yet'), h('p', {}, 'Take one with a guide on screen, or bring in photos you already have. They stay on this device.'),
      h('div', { class: 'row' }, h('a', { class: 'btn primary', href: shootHome() }, icon('camera'), 'Take a photo'), h('button', { type: 'button', class: 'btn', onclick: choose }, icon('image-plus'), 'Import photos'))));
    const list = shown();
    if (!list.length) return grid.replaceChildren(h('p', { class: 'quiet ph-none' }, filter === 'fav' ? 'Tap the heart on a photo to keep it here.' : filter === 'unsaved' ? 'Everything you took is saved to your phone.' : 'No photos here.'));
    const days = new Map(); for (const p of list) { const k = new Date(takenTime(p)).toDateString(); days.has(k) ? days.get(k).push(p) : days.set(k, [p]); }
    grid.replaceChildren(...[...days].map(([k, ps]) => h('section', { class: 'ph-day' }, h('h2', {}, dayName(k)), h('div', { class: 'ph-grid' }, ps.map(cell)))));
    marks();
  }
  function marks() {
    for (const [id, c] of cells) { const n = picked.indexOf(id) + 1; c.classList.toggle('picking', picking); c.classList.toggle('on', !!n); c.lastChild.textContent = n || ''; if (picking) { c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', String(!!n)); } else { c.removeAttribute('role'); c.removeAttribute('aria-checked'); } }
  }
  function drawBar() {
    bar.hidden = !picking; const none = !picked.length;
    const list = picked.map(id => photos.find(p => p.id === id)).filter(Boolean);
    // Files are made ready before the tap, because iPhone only opens the share menu straight from one.
    files = list.map((p, i) => fileFor(p, i + 1));
    bar.replaceChildren(h('button', { type: 'button', class: 'btn primary', disabled: none, onclick: () => go('#/create/new?photos=' + picked.join(',')) }, icon('layout-grid'), 'Make a post'),
      h('button', { type: 'button', class: 'btn ph-save', disabled: none, onclick: save, 'aria-label': 'Save to phone' }, icon('download'), h('span', {}, 'Save')),
      iconBtn('trash-2', 'Delete selected photos', remove, { disabled: none }));
  }
  function draw() { drawHead(); drawNotice(); drawChips(); drawGrid(); drawBar(); }
  function setPicking(on) { picking = on; picked = []; draw(); }
  function toggle(id) { const i = picked.indexOf(id); i < 0 ? picked.push(id) : picked.splice(i, 1); marks(); drawHead(); drawBar(); }
  async function save() {
    const ids = [...picked];
    try {
      const r = await saveFiles(files); if (r === 'cancelled') return;
      await markSaved(ids);
      toast(r === 'shared' ? `${plural(ids.length, 'photo')} handed over` : `${plural(ids.length, 'photo')} downloaded`); if (!dead) setPicking(false);
    } catch (e) { toast(explain(e)); }
  }
  async function remove() {
    const list = picked.map(id => photos.find(p => p.id === id)).filter(Boolean);
    try { if (await deleteWithUndo(list) && !dead) setPicking(false); } catch (e) { toast(explain(e)); }
  }
  async function choose() { take(await pickImages()); }
  async function take(list) {
    if (!list.length || importing) return;
    importing = true; const now = Date.now(), errors = []; let ok = 0, firstId = null;
    const bar = h('progress', { max: list.length, value: 0, 'aria-label': 'Import progress' }), text = h('p', {});
    work.replaceChildren(h('div', { class: 'ph-work' }, text, bar)); drawHead();
    for (const [i, f] of list.entries()) {
      text.textContent = `Importing ${i + 1} of ${list.length}`;
      // The first one picked ends up first in the grid.
      try { const rec = await addPhoto(f, { source: 'import', createdAt: now - i }); firstId ||= rec.id; ok++; } catch (e) {
        if (isQuotaError(e)) { const left = list.length - i; errors.push([left === 1 ? f.name || 'Pasted picture' : `${left} photos were not imported.`, explain(e)]); break; }
        errors.push([f.name || 'Pasted picture', await openError(f, e)]);
      }
      bar.value = i + 1;
    }
    importing = false; if (dead) return toast(errors.length ? `${plural(ok, 'photo')} imported, some could not be` : `${plural(ok, 'photo')} imported`);
    work.replaceChildren(); if (ok) { filter = 'all'; toast(`${plural(ok, 'photo')} imported`); }
    if (errors.length) work.replaceChildren(h('div', { class: 'ph-errors' }, h('div', {}, h('strong', {}, 'Some photos could not be imported'), h('ul', {}, errors.map(([n, m]) => h('li', {}, h('b', {}, n), ' ', m)))), iconBtn('x', 'Dismiss', () => work.replaceChildren())));
    await refresh();
    // Older photos land further down, by the day they were taken, so go to them.
    const c = !dead && firstId && cells.get(firstId); if (c) { const r = c.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight - 90) c.scrollIntoView({ block: 'center' }); }
  }
  async function refresh() {
    clearTimeout(timer); if (dead) return;
    const next = await listPhotos(); if (dead) return;
    photos = next; const live = new Set(photos.map(keyOf)); for (const [k, u] of urls) if (!live.has(k)) { URL.revokeObjectURL(u); urls.delete(k); }
    picked = picked.filter(id => photos.some(p => p.id === id)); draw();
  }
  const changed = () => { if (importing) return; clearTimeout(timer); timer = setTimeout(refresh, 120); };
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  const on = {
    library: changed,
    dragenter: e => { if (hasFiles(e)) { e.preventDefault(); depth++; drop.hidden = false; } }, dragover: e => { if (hasFiles(e)) e.preventDefault(); },
    dragleave: () => { depth = Math.max(0, depth - 1); if (!depth) drop.hidden = true; },
    drop: e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; drop.hidden = true; take([...e.dataTransfer.files]); },
    paste: e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); take(f); } },
    keydown: e => { if (e.key === 'Escape' && picking && !document.querySelector('dialog[open]')) setPicking(false); },
  };
  for (const [k, f] of Object.entries(on)) addEventListener(k, f);
  draw(); if (scroll && !picking) scrollTo(0, scroll);
  return () => { dead = true; clearTimeout(timer); io.disconnect(); for (const [k, f] of Object.entries(on)) removeEventListener(k, f); for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); };
}
function dayName(key) {
  const d = new Date(key), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (key === now.toDateString()) return 'Today'; if (key === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
