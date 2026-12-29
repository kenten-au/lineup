// Create: choose photos, see ideas made from them, or open a saved draft.
import { h, icon, iconBtn, toast, sheet, pickImages, go, plural, isDesktop } from '../ui.js';
import { listPhotos, getPhoto, addPhoto, listDrafts, saveDraft, deleteDraft, isQuotaError } from '../store.js';
import { RATIOS, MAX_PHOTOS, slidesOf, slideCount } from './templates.js';
import { suggest, compose, slideRange, goodSlides } from './suggest.js';
import { Bank, mini, loadType } from './render.js';

/** Bring files into the library one by one. Returns the new ids in the order they were taken. */
export async function importFiles(files, onStep) {
  const recs = []; let bad = 0, n = 0;
  for (const f of files) { onStep?.(++n, files.length); try { recs.push(await addPhoto(f, f.lastModified ? { createdAt: f.lastModified } : {})); } catch (e) { if (isQuotaError(e)) { toast('This device is out of space. Free some up, then add the rest.'); break; } bad++; } }
  if (bad) toast(`${plural(bad, 'file')} could not be opened as a photo`);
  return recs.sort((a, b) => a.createdAt - b.createdAt).map(r => r.id);
}
/** Choose photos from Lineup or from the device. Resolves to ids in the order tapped (empty when closed). */
export async function choosePhotos({ max = MAX_PHOTOS, title = 'Choose photos', single = false } = {}) {
  const all = await listPhotos(), picked = [], urls = []; let result = [], s;
  if (single) max = 1;
  const go1 = h('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => { result = picked.slice(); s.close(); } }, 'Choose photos'), tiles = new Map();
  const draw = () => { for (const [id, el] of tiles) { const i = picked.indexOf(id); el.setAttribute('aria-pressed', String(i >= 0)); el.querySelector('b').textContent = i >= 0 ? i + 1 : ''; } go1.disabled = !picked.length; go1.textContent = picked.length ? `Use ${plural(picked.length, 'photo')}` : 'Choose photos'; };
  const tap = id => { const i = picked.indexOf(id); if (i >= 0) picked.splice(i, 1); else if (single) { result = [id]; return s.close(); } else if (picked.length >= max) return toast(`Up to ${max} photos at a time`); else picked.push(id); draw(); };
  const note = h('p', { class: 'small', 'aria-live': 'polite' }), device = h('button', { type: 'button', class: 'btn', onclick: async () => {
    const files = await pickImages({ multiple: !single }); if (!files.length) return; device.disabled = true; if (files.length > max) toast(`Took the first ${max} photos`);
    const ids = await importFiles(files.slice(0, max), (i, n) => { note.textContent = `Adding photo ${i} of ${n}`; }); device.disabled = false; result = [...picked, ...ids].slice(0, max); s.close(); } }, icon('image-plus'), isDesktop() ? 'From this computer' : 'From this phone');
  const cells = all.map((p, i) => { const url = URL.createObjectURL((p.edited || p).thumb); urls.push(url); const el = h('button', { type: 'button', class: 'st-pick', 'aria-pressed': 'false', 'aria-label': `Photo ${i + 1}, ${new Date(p.createdAt).toLocaleDateString()}`, onclick: () => tap(p.id) }, h('img', { src: url, alt: '', loading: 'lazy' }), h('b', {})); tiles.set(p.id, el); return el; });
  s = sheet(title, h('div', { class: 'row' }, device, !single && all.length > 1 ? h('button', { type: 'button', class: 'btn plain', onclick: () => { picked.splice(0, picked.length, ...all.slice(0, max).reverse().map(p => p.id)); draw(); } }, all.length > max ? `Newest ${max}` : 'Select all') : null), note,
    all.length ? h('div', { class: 'st-picks' }, cells) : h('p', { class: 'quiet' }, 'Photos you add stay on this device.'), single || !all.length ? null : h('div', { class: 'st-pickbar' }, go1));
  await s.closed; urls.forEach(u => URL.revokeObjectURL(u)); return result;
}
const strip = (doc, bank, w, most = 4) => { const all = slidesOf(doc), show = all.slice(0, most), r = RATIOS[doc.ratio]; return h('div', { class: 'st-strip', 'aria-hidden': 'true' }, show.map(({ section, part }) => h('div', { class: 'st-strip-slide' + (part ? ' joined' : '') }, mini(section, part, r, w, bank))), all.length > most ? h('span', { class: 'st-more' }, `+${all.length - most}`) : null); };
export async function createDraft(doc, ids, title) { const d = await saveDraft({ name: title || 'Untitled post', photos: ids, ratio: doc.ratio, mode: doc.mode || 'post', sections: doc.sections }); go('/create/' + d.id); }

/** Ideas made from the chosen photos. Used here and by #/create/new?photos=… */
export async function renderIdeas(root, ids, onBack) {
  const recs = (await Promise.all(ids.slice(0, MAX_PHOTOS).map(getPhoto))).filter(Boolean), bank = new Bank();
  if (!recs.length) { root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h1', {}, 'Those photos are no longer here'), h('a', { class: 'btn primary', href: '#/create' }, 'Choose other photos')))); return () => {}; }
  root.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'row' }, h('span', { class: 'busy' }), 'Laying out your photos')));
  await Promise.all([bank.add(recs), loadType()]);
  const use = bank.photos(recs.map(r => r.id)), all = use.map(p => p.id), n = use.length, w = isDesktop() ? 132 : 108; let ratio = '4:5';
  const card = (s, wide) => { const c = slideCount(s.doc); return h('button', { type: 'button', class: 'st-idea' + (wide ? ' wide' : ''), onclick: () => createDraft(s.doc, all, s.title) }, strip(s.doc, bank, w, wide ? 20 : c === 1 ? 1 : 3), h('span', { class: 'st-idea-t' }, h('strong', {}, s.title), h('span', { class: 'quiet small' }, plural(c, s.doc.mode === 'split' ? 'post' : 'slide'))), h('span', { class: 'small' }, s.why)); };
  const ideas = suggest(use, { limit: 20 }).filter(s => s.id !== 'mix'), parts = [];
  if (n >= 5) {
    const { min, max } = slideRange(n); let slides = goodSlides(n), doc; const out = h('output', {}), view = h('div', { class: 'st-mix-view' });
    const draw = () => { doc = compose('mix', use, ratio, slides); out.textContent = plural(slides, 'slide'); const keep = view.firstChild?.scrollLeft || 0; view.replaceChildren(strip(doc, bank, w, 20)); view.firstChild.scrollLeft = keep; };
    draw();
    parts.push(h('section', { class: 'st-mix' }, h('h2', {}, `${n} photos, one post`), h('p', {}, 'A full first photo, then smaller sets. Fewer slides means more photos on each one.'), view,
      h('label', { class: 'st-mix-range' }, h('span', { class: 'row' }, h('span', {}, 'How many slides'), out), h('input', { type: 'range', min, max, step: 1, value: slides, oninput: e => { slides = +e.target.value; draw(); } })),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => createDraft(doc, all, 'Mixed story') }, 'Use this layout'), h('button', { type: 'button', class: 'btn plain', onclick: () => { ratio = ratio === '4:5' ? '3:4' : '4:5'; draw(); toast(ratio === '3:4' ? 'Taller slides that fill your profile grid' : 'Back to 4:5, the usual size'); } }, icon('crop'), 'Switch shape'))));
  }
  root.replaceChildren(h('div', { class: 'page stack' }, h('div', { class: 'page-head' }, iconBtn('arrow-left', 'Back', onBack || (() => go('/create'))), h('h1', {}, plural(n, 'photo') + ' ready')), ...parts, h('h2', {}, parts.length ? 'Or try one of these' : 'Pick a layout'), h('p', { class: 'quiet' }, 'These use your photos. You can change everything afterwards.'), h('div', { class: 'st-ideas' }, ideas.map(s => card(s)))));
  root.querySelector('h1').tabIndex = -1; scrollTo(0, 0);
  return () => bank.dispose();
}
export async function render(root) {
  let off = null, bank = null, dead = false;
  const start = async many => { const ids = await choosePhotos({ title: many ? `Choose up to ${MAX_PHOTOS} photos` : 'Choose photos' }); if (!ids.length || dead) return; off?.(); off = await renderIdeas(root, ids, home); if (dead) off(); };
  async function home() {
    off?.(); off = null; bank?.dispose(); bank = new Bank();
    const drafts = await listDrafts(), first = drafts.map(d => d.sections?.[0]?.cells.map(c => c.photo) || []).flat().filter(Boolean);
    await Promise.all([loadType(), bank.add(await Promise.all([...new Set(first)].map(getPhoto)))]); if (dead) return bank.dispose();
    const demo = [[6, 6, 62, 55], [74, 14, 52, 40], [6, 65, 40, 29], [52, 65, 42, 29], [106, 65, 48, 29], [132, 6, 62, 55], [160, 65, 80, 29], [206, 6, 88, 55], [246, 65, 48, 29]];
    root.replaceChildren(h('div', { class: 'page stack st-home' },
      h('section', { class: 'st-hero' }, h('div', { class: 'stack' }, h('h1', {}, 'Put your photos in one good post'), h('p', {}, 'Choose photos and see them laid out straight away. Share more of them without filling anyone\'s feed.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => start(false) }, icon('images'), 'Choose photos'), h('button', { type: 'button', class: 'btn', onclick: () => start(true) }, icon('layers'), 'I have a lot of photos'))),
        h('div', { class: 'st-demo', 'aria-hidden': 'true' }, demo.map(([x, y, w, hh], i) => h('i', { style: { left: x / 3 + '%', top: y + '%', width: w / 3 + '%', height: hh + '%' }, class: 'd' + i % 4 })), h('u', { style: { left: '33.33%' } }), h('u', { style: { left: '66.66%' } }))),
      drafts.length ? h('h2', {}, 'Your drafts') : null,
      drafts.length ? h('ul', { class: 'st-drafts' }, drafts.map(d => {
        const c = d.sections?.length ? mini(d.sections[0], 0, RATIOS[d.ratio] || RATIOS['4:5'], 150, bank) : null;
        return h('li', {}, h('a', { href: '#/create/' + d.id, class: 'st-draft' }, h('span', { class: 'st-draft-pic' }, c), h('strong', {}, d.name), h('span', { class: 'quiet small' }, `${plural(slideCount(d), 'slide')}, ${new Date(d.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`)), iconBtn('ellipsis', `Options for ${d.name}`, () => menu(d), { class: 'icon-btn st-draft-menu' }));
      })) : null));
  }
  function menu(d) {
    const name = h('input', { type: 'text', value: d.name, maxlength: 60 });
    const s = sheet('Draft options', h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary', onclick: async () => { await saveDraft({ ...d, name: name.value.trim() || 'Untitled post' }); s.close(); home(); } }, 'Save name'),
      h('button', { type: 'button', class: 'btn', onclick: async () => { const { id, createdAt, ...copy } = d; await saveDraft({ ...copy, name: `${d.name} copy`.slice(0, 60) }); s.close(); await home(); toast('Draft copied'); } }, icon('copy'), 'Duplicate'),
      h('button', { type: 'button', class: 'btn danger', onclick: async () => { await deleteDraft(d.id); s.close(); await home(); toast('Draft deleted', { action: 'Undo', onAction: async () => { await saveDraft(d); if (!dead) home(); } }); } }, icon('trash-2'), 'Delete')), h('p', { class: 'quiet small' }, 'Deleting a draft keeps your photos.'));
  }
  await home();
  return () => { dead = true; off?.(); bank?.dispose(); };
}
