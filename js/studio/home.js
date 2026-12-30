// Create: choose photos, see ideas made from them, or open a saved draft.
import { h, icon, iconBtn, toast, sheet, pickImages, go, plural, isDesktop } from '../ui.js';
import { makeCanvas, context, loadImage } from '../images.js';
import { listPhotos, getPhoto, addPhoto, listDrafts, saveDraft, getDraft, current, deleteDraft, isQuotaError } from '../store.js';
import { refs } from '../data/refs.js';
import { RATIOS, MAX_PHOTOS, slidesOf, slideCount, timeOf } from './templates.js';
import { suggest, compose, slideRange, goodSlides, GALLERY, SUITS, POSTS, suits } from './suggest.js';
import { Bank, mini, loadType, release } from './render.js';

/** Bring files into the library one by one. Returns the new ids in the order they were taken. */
export async function importFiles(files, onStep) {
  const recs = []; let bad = 0, n = 0;
  for (const f of files) { onStep?.(++n, files.length); try { recs.push(await addPhoto(f, f.lastModified ? { createdAt: f.lastModified } : {})); } catch (e) { if (isQuotaError(e)) { toast('This device is out of space. Free some up, then add the rest.'); break; } bad++; } }
  if (bad) toast(`${plural(bad, 'file')} could not be opened as a photo`);
  return recs.sort((a, b) => timeOf(a) - timeOf(b)).map(r => r.id);
}
/** Is the library empty? Known before the tap, because iPhone opens its photo picker only straight from one. null = not sure. */
let empty = null, checks = 0;
async function checkLibrary() { const id = ++checks; empty = null; try { const n = (await listPhotos()).length; if (id === checks) empty = n === 0; } catch { /* the sheet still works */ } }
// Wait for a long import to finish instead of reading the whole library after every photo.
let soon = 0; addEventListener('library', () => { empty = null; checks++; clearTimeout(soon); soon = setTimeout(checkLibrary, 400); }); checkLibrary();
/** Nothing in Lineup yet, so go straight to the phone's own photos. */
async function fromDevice(max, multiple) {
  const files = await pickImages({ multiple }); if (!files.length) return [];
  const note = h('p', { 'aria-live': 'polite' }, 'Adding your photos'), s = sheet('Adding photos', h('div', { class: 'row' }, h('span', { class: 'busy' }), note));
  try { if (files.length > max) toast(`Took the first ${max} photos`); return await importFiles(files.slice(0, max), (i, n) => { note.textContent = `Adding photo ${i} of ${n}`; }); } finally { s.close(); }
}
/** Choose photos from Lineup or from the device. Resolves to ids in the order tapped (empty when closed). */
export async function choosePhotos({ max = MAX_PHOTOS, title = 'Choose photos', single = false, min = 1, hint = '' } = {}) {
  if (empty) return fromDevice(single ? 1 : max, !single);   // before any await, or iPhone blocks the picker
  const all = (await listPhotos()).sort((a, b) => timeOf(b) - timeOf(a)), picked = [], urls = []; let result = [], s;
  if (single) max = 1;
  const go1 = h('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => { result = picked.slice(); s.close(); } }, 'Choose photos'), tiles = new Map();
  const draw = () => { for (const [id, el] of tiles) { const i = picked.indexOf(id); el.setAttribute('aria-pressed', String(i >= 0)); el.querySelector('b').textContent = i >= 0 ? i + 1 : ''; } const need = min - picked.length; go1.disabled = need > 0; go1.textContent = need > 0 ? (picked.length || min > 1 ? `Choose ${need}${picked.length ? ' more' : ' or more'}` : 'Choose photos') : `Use ${plural(picked.length, 'photo')}`; };
  const tap = id => { const i = picked.indexOf(id); if (i >= 0) picked.splice(i, 1); else if (single) { result = [id]; return s.close(); } else if (picked.length >= max) return toast(`Up to ${max} photos at a time`); else picked.push(id); draw(); };
  const note = h('p', { class: 'small', 'aria-live': 'polite' }), device = h('button', { type: 'button', class: 'btn', onclick: async () => {
    const files = await pickImages({ multiple: !single }); if (!files.length) return; device.disabled = true; if (files.length > max) toast(`Took the first ${max} photos`);
    const ids = await importFiles(files.slice(0, max), (i, n) => { note.textContent = `Adding photo ${i} of ${n}`; }); device.disabled = false; result = [...picked, ...ids].slice(0, max); s.close(); } }, icon('image-plus'), isDesktop() ? 'From this computer' : 'From this phone');
  const cells = all.map((p, i) => { const url = URL.createObjectURL((p.edited || p).thumb); urls.push(url); const el = h('button', { type: 'button', class: 'st-pick', 'aria-pressed': 'false', 'aria-label': `Photo ${i + 1}, ${new Date(timeOf(p)).toLocaleDateString()}`, onclick: () => tap(p.id) }, h('img', { src: url, alt: '', loading: 'lazy' }), h('b', {})); tiles.set(p.id, el); return el; });
  draw();
  s = sheet(title, hint ? h('p', {}, hint) : null, h('div', { class: 'row' }, device, !single && all.length > 1 ? h('button', { type: 'button', class: 'btn plain', onclick: () => { picked.splice(0, picked.length, ...all.slice(0, max).reverse().map(p => p.id)); draw(); } }, all.length > max ? `Newest ${max}` : 'Select all') : null), note,
    all.length ? h('div', { class: 'st-picks' }, cells) : h('p', { class: 'quiet' }, 'Photos you add stay on this device.'), single || !all.length ? null : h('div', { class: 'st-pickbar' }, go1));
  await s.closed; urls.forEach(u => URL.revokeObjectURL(u)); return result;
}
const strip = (doc, bank, w, most = 4) => { const all = slidesOf(doc), show = all.slice(0, most), r = RATIOS[doc.ratio]; return h('div', { class: 'st-strip', 'aria-hidden': 'true' }, show.map(({ section, part }) => h('div', { class: 'st-strip-slide' + (part ? ' joined' : '') }, mini(section, part, r, w, bank))), all.length > most ? h('span', { class: 'st-more' }, `+${all.length - most}`) : null); };
let making = false;
export async function createDraft(doc, ids, title, faces = {}) {
  if (making) return; making = true;   // a double tap must not leave two drafts
  try { const d = await saveDraft({ name: title || 'Untitled post', photos: ids, ratio: doc.ratio, mode: doc.mode || 'post', sections: doc.sections, faces, caption: '' }); go('/create/' + d.id); }
  catch (e) { toast(isQuotaError(e) ? 'This device is out of space, so the draft was not saved' : 'The draft could not be saved. Try again.'); }
  finally { making = false; }
}

/** Ideas made from the chosen photos. Used here and by #/create/new?photos=… */
export async function renderIdeas(root, ids, onBack) {
  const recs = (await Promise.all(ids.slice(0, MAX_PHOTOS).map(getPhoto))).filter(Boolean), bank = new Bank();
  if (!recs.length) { root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h1', {}, 'Those photos are no longer here'), h('a', { class: 'btn primary', href: '#/create' }, 'Choose other photos')))); return () => {}; }
  root.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'row' }, h('span', { class: 'busy' }), 'Laying out your photos')));
  await Promise.all([bank.add(recs), loadType()]);
  const use = bank.photos(recs.map(r => r.id)), all = use.map(p => p.id), n = use.length, w = isDesktop() ? 132 : 108; let ratio = '4:5'; const faces = {}; let redo = null;
  const card = (s, wide) => { const c = slideCount(s.doc); return h('button', { type: 'button', class: 'st-idea' + (wide ? ' wide' : ''), onclick: () => createDraft(s.doc, all, s.title, faces) }, strip(s.doc, bank, w, wide ? 20 : c === 1 ? 1 : 3), h('span', { class: 'st-idea-t' }, h('strong', {}, s.title), h('span', { class: 'quiet small' }, plural(c, s.doc.mode === 'split' ? 'post' : 'slide'))), h('span', { class: 'small' }, s.why)); };
  const ideas = () => suggest(use, { limit: 20 }).filter(s => s.id !== 'mix').map(s => card(s)), parts = [], list = h('div', { class: 'st-ideas' }, ideas());
  if (n >= 5) {
    const { min, max } = slideRange(n); let slides = goodSlides(n), doc; const out = h('output', {}), view = h('div', { class: 'st-mix-view' });
    const draw = () => { doc = compose('mix', use, ratio, slides); out.textContent = plural(slides, 'slide'); const keep = view.firstChild?.scrollLeft || 0; release(view); view.replaceChildren(strip(doc, bank, w, 20)); view.firstChild.scrollLeft = keep; };
    let raf = 0; const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!bank.dead) draw(); }); };
    draw(); redo = draw;
    parts.push(h('section', { class: 'st-mix' }, h('h2', {}, `${n} photos, one post`), h('p', {}, 'One full photo first, even sets in the middle, one to finish. Fewer slides means more photos on each one.'), view,
      h('label', { class: 'st-mix-range' }, h('span', { class: 'row' }, h('span', {}, 'How many slides'), out), h('input', { type: 'range', min, max, step: 1, value: slides, oninput: e => { slides = +e.target.value; out.textContent = plural(slides, 'slide'); soon(); } })),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => createDraft(doc, all, 'Mixed story', faces) }, 'Use this layout'), h('button', { type: 'button', class: 'btn plain', onclick: () => { ratio = ratio === '4:5' ? '3:4' : '4:5'; draw(); toast(ratio === '3:4' ? 'Taller slides that fill your profile grid' : 'Back to 4:5, the usual size'); } }, icon('crop'), 'Switch shape'))));
  }
  root.replaceChildren(h('div', { class: 'page stack' }, h('div', { class: 'page-head' }, iconBtn('arrow-left', 'Back', onBack || (() => go('/create'))), h('h1', {}, plural(n, 'photo') + ' ready')), ...parts, h('h2', {}, parts.length ? 'Or try one of these' : 'Pick a layout'), h('p', { class: 'quiet' }, 'These use your photos. You can change everything afterwards.'), list));
  root.querySelector('h1').tabIndex = -1; scrollTo(0, 0);
  // Faces turn up a moment later. Then every crop is set again so nobody loses their head.
  bank.look(all, faces).then(found => { if (!found || bank.dead) return; redo?.(); const at = [...list.children].indexOf(document.activeElement); release(list); list.replaceChildren(...ideas()); list.children[at]?.focus({ preventScroll: true }); });
  return () => { bank.dispose(); release(root); };
}
/** Reference photos for the gallery. Until they load, or if they are missing, plain tones stand in. */
const DEMO = ['landmark', 'portrait', 'group', 'food', 'landscape', 'street', 'pet', 'architecture', 'full-body', 'closeup', 'foreground', 'night', 'leading-lines', 'product', 'golden-spiral', 'framing', 'silhouette', 'negative-space'];
async function demoBank() {
  const info = await refs(), pics = new Map(), list = [];
  await Promise.all(DEMO.map(async (id, i) => {
    const r = info[id]; let img = null;
    if (r?.src) try { const src = await loadImage(r.src.includes('/') ? r.src : 'assets/ref/' + r.src), k = 420 / Math.max(src.naturalWidth, src.naturalHeight); img = makeCanvas(src.naturalWidth * k, src.naturalHeight * k); const g = context(img); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, img.width, img.height); } catch { img = null; }
    if (!img) { img = makeCanvas(i % 3 ? 30 : 40, i % 3 ? 40 : 30); const g = img.getContext('2d'); g.fillStyle = `hsl(202 ${10 + i % 4 * 3}% ${42 + i * 17 % 40}%)`; g.fillRect(0, 0, 40, 40); }
    pics.set(id, img); const f = r?.focus;
    list[i] = { id, w: img.width, h: img.height, faces: f && ['portrait', 'group', 'full-body', 'street', 'pet'].includes(id) ? [{ x: f[0] - .06, y: f[1] - .06, w: .12, h: .12 }] : null };
  }));
  const widest = list.reduce((a, b) => b.w / b.h > a.w / a.h ? b : a);
  return { get: id => pics.get(String(id).split('~')[0]) || null, photos: (n, id) => n === 1 ? [widest] : id === 'stack3' ? list.slice().sort((a, b) => b.w / b.h - a.w / a.h).slice(0, n) : Array.from({ length: n }, (_, i) => i < list.length ? list[i] : { ...list[i % list.length], id: list[i % list.length].id + '~' + i }), dispose: () => pics.forEach(c => { c.width = 0; }) };
}
let demo;
const gallery = (bank, choose) => h('section', { class: 'stack st-gallery' }, h('p', { class: 'quiet' }, 'See what each one looks like, then add your own photos.'),
  GALLERY.map(g => h('div', { class: 'st-shelf' }, h('h3', {}, g.name), h('div', { class: 'st-shelf-row' }, g.ids.map(id => {
    const doc = compose(id, bank.photos(SUITS[id].show, id)); if (!doc) return null; const all = slidesOf(doc), r = RATIOS[doc.ratio], ph = 150, w = Math.round(ph * r.w / r.h);
    return h('button', { type: 'button', class: 'st-lay', onclick: () => choose(id) }, h('span', { class: 'st-strip', 'aria-hidden': 'true' }, all.slice(0, 3).map(({ section, part }) => h('span', { class: 'st-strip-slide' + (part ? ' joined' : '') }, mini(section, part, r, w, bank)))),
      h('strong', {}, POSTS[id].name), h('span', { class: 'small quiet' }, suits(id)), h('span', { class: 'small' }, SUITS[id].when));
  })))));
export async function render(root) {
  let off = null, bank = null, dead = false;
  /** From the gallery: pick photos, then open that layout straight away. */
  async function useTemplate(id) {
    const t = SUITS[id], name = POSTS[id].name, ids = await choosePhotos({ title: name, hint: `Works with ${suits(id)}.`, max: t.max, min: t.min }); if (!ids.length || dead) return;
    const recs = (await Promise.all(ids.map(getPhoto))).filter(Boolean).map(r => ({ ...current(r), id: r.id, blob: null, thumb: null })), doc = compose(id, recs); if (dead) return;
    if (doc) return createDraft(doc, recs.map(r => r.id), name);
    toast(recs.length < t.min ? `${name} needs at least ${plural(t.min, 'photo')}. These layouts fit yours.` : `${name} would need too many slides. These layouts fit yours.`); off?.(); off = await renderIdeas(root, ids, home); if (dead) off();
  }
  const start = async many => { const ids = await choosePhotos({ title: many ? `Choose up to ${MAX_PHOTOS} photos` : 'Choose photos' }); if (!ids.length || dead) return; off?.(); off = await renderIdeas(root, ids, home); if (dead) off(); };
  async function home() {
    off?.(); off = null; bank?.dispose(); bank = new Bank();
    const drafts = await listDrafts(), first = drafts.map(d => d.sections?.[0]?.cells.map(c => c.photo) || []).flat().filter(Boolean);
    demo ||= await demoBank(); await Promise.all([loadType(), bank.add(await Promise.all([...new Set(first)].map(getPhoto)))]); if (dead) return bank.dispose();
    const show = compose('collage', demo.photos(9)), sample = h('div', { class: 'st-demo', 'aria-hidden': 'true' }, slidesOf(show).map(x => mini(x.section, x.part, RATIOS['4:5'], 200, demo)), [1, 2].map(i => h('u', { style: { left: i / 3 * 100 + '%' } }))); release(root);
    root.replaceChildren(h('div', { class: 'page stack st-home' },
      h('section', { class: 'st-hero' }, h('div', { class: 'stack' }, h('h1', {}, 'Put your photos in one good post'), h('p', {}, 'Choose photos and see them laid out straight away. Share more of them without filling anyone\'s feed.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => start(false) }, icon('images'), 'Choose photos'), h('button', { type: 'button', class: 'btn', onclick: () => start(true) }, icon('layers'), 'I have a lot of photos'))),
        sample),
      drafts.length ? h('h2', {}, 'Your drafts') : null,
      drafts.length ? h('ul', { class: 'st-drafts' }, drafts.map(d => {
        const c = d.sections?.length ? mini(d.sections[0], 0, RATIOS[d.ratio] || RATIOS['4:5'], 150, bank) : null;
        return h('li', {}, h('a', { href: '#/create/' + d.id, class: 'st-draft' }, h('span', { class: 'st-draft-pic' }, c), h('strong', {}, d.name), h('span', { class: 'quiet small' }, `${plural(slideCount(d), 'slide')}, ${new Date(d.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`)), iconBtn('ellipsis', `Options for ${d.name}`, () => menu(d), { class: 'icon-btn st-draft-menu' }));
      })) : null, h('details', { class: 'gd-fold' }, h('summary', {}, h('span', {}, 'Browse layouts'), icon('chevron-down')), gallery(demo, useTemplate))));
  }
  function menu(d) {
    const name = h('input', { type: 'text', value: d.name, maxlength: 60 });
    const s = sheet('Draft options', h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary', onclick: async () => { await saveDraft({ ...(await getDraft(d.id) || d), name: name.value.trim() || 'Untitled post' }); s.close(); home(); } }, 'Save name'),
      h('button', { type: 'button', class: 'btn', onclick: async () => { const { id, createdAt, ...copy } = d; await saveDraft({ ...copy, name: `${d.name} copy`.slice(0, 60) }); s.close(); await home(); toast('Draft copied'); } }, icon('copy'), 'Duplicate'),
      h('button', { type: 'button', class: 'btn danger', onclick: async () => { await deleteDraft(d.id); s.close(); await home(); toast('Draft deleted', { action: 'Undo', onAction: async () => { await saveDraft(d); if (!dead) home(); } }); } }, icon('trash-2'), 'Delete')), h('p', { class: 'quiet small' }, 'Deleting a draft keeps your photos.'));
  }
  await home();
  return () => { dead = true; off?.(); bank?.dispose(); release(root); };
}
