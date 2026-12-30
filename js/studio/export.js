// Full-size export: one slide at a time, from the original files.
import { h, icon, sheet, toast, plural } from '../ui.js';
import { makeCanvas, context, toBlob, asFile, saveFiles } from '../images.js';
import { getPhoto, current } from '../store.js';
import { settings } from '../settings.js';
import { RATIOS, slidesOf, slideCount, rects, photoRect, place } from './templates.js';
import { paintFull, loadType, mini, release } from './render.js';

export const exportSize = (ratio, width = 1080) => { const r = RATIOS[ratio], k = Math.min(width / r.w, Math.sqrt(16e6 / (r.w * r.h))); return { W: Math.round(r.w * k), H: Math.round(r.h * k) }; };
export async function renderSlide(doc, i, { width = 1080, type = 'image/jpeg', onMissing } = {}) {
  const { section, part } = slidesOf(doc)[i], { W, H } = exportSize(doc.ratio, width), c = makeCanvas(W, H), g = context(c, { alpha: type === 'image/png' });
  if (!g) throw new Error('Not enough memory for this size. Try the standard size.');
  try {
    await loadType();
    await paintFull(g, section, part, W, H, async id => { const p = await getPhoto(id); return p && current(p).blob; }, onMissing);
    return await toBlob(c, type, .95);
  } finally { c.width = c.height = 0; }
}
/** Photos that would be stretched past their real size, so they look soft. */
export function softPhotos(doc, bank, width = 1080) {
  const { W, H } = exportSize(doc.ratio, width), out = []; let at = 1;
  for (const s of doc.sections) { const rs = rects(s, W, H); s.cells.forEach((c, i) => { const p = c.photo && bank.rec(c.photo); if (!p) return; const q = photoRect(c, rs[i]), k = place(c, p.w, p.h, q.w, q.h).scale; if (k > 1.15) out.push({ slide: at + Math.floor(c.x), cell: c.id, scale: k }); }); at += s.span; }
  return out;
}
export function openExport(doc, bank, onCaption) {
  const total = slideCount(doc), holes = doc.sections.reduce((n, s) => n + s.cells.filter(c => !c.photo || !bank.has(c.photo)).length, 0);
  let width = 1080, type = settings().exportFormat === 'png' ? 'image/png' : 'image/jpeg', run = 0, dead = false, optsOpen = false;
  const body = h('div', { class: 'stack' }), s = sheet('Save your post', body); s.closed.then(() => { dead = true; run++; });
  const pick = (label, opts, get, set) => h('div', { class: 'st-seg-row' }, h('span', {}, label), h('div', { class: 'st-seg', role: 'group', 'aria-label': label }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(get() === v), onclick: () => { set(v); prepare(); } }, t))));
  async function prepare() {
    const id = ++run, files = [], miss = new Set(), bar = h('progress', { max: total, value: 0, 'aria-label': 'Preparing photos' }), msg = h('p', { 'aria-live': 'polite' }, `Preparing slide 1 of ${total}`), { W, H } = exportSize(doc.ratio, width), soft = softPhotos(doc, bank, width);
    const opts = h('details', { class: 'gd-fold', open: optsOpen, ontoggle: e => { optsOpen = e.target.open; } }, h('summary', {}, h('span', {}, 'Size and file type'), icon('chevron-down')), h('div', { class: 'stack tight' }, pick('Size', [[1080, 'Standard'], [2160, 'Larger']], () => width, v => { width = v; }), pick('File type', [['image/jpeg', 'JPEG'], ['image/png', 'PNG']], () => type, v => { type = v; }),
      h('p', { class: 'quiet small' }, `${plural(total, 'photo')}, ${W} by ${H}. ${width === 1080 ? 'This is the size Instagram uses.' : 'For printing or keeping. Instagram makes it smaller.'} No watermark.`)));
    const warn = [holes ? `${plural(holes, 'space')} without a photo. ${holes === 1 ? 'It' : 'They'} will show the background.` : '', soft.length ? `${plural(soft.length, 'photo')} may look soft (slide ${[...new Set(soft.map(x => x.slide))].slice(0, 6).join(', ')}). Use a smaller space or zoom out.` : ''].filter(Boolean).map(t => h('p', { class: 'st-warn small' }, icon('triangle-alert'), h('span', {}, t)));
    const slot = h('div', { class: 'stack tight' }, msg, bar); body.replaceChildren(...warn, slot, opts);
    try {
      for (let i = 0; i < total; i++) { msg.textContent = `Preparing slide ${i + 1} of ${total}`; const blob = await renderSlide(doc, i, { width, type, onMissing: x => bank.has(x) && miss.add(i + 1) }); if (id !== run) return; files.push(asFile(blob, `lineup-${String(i + 1).padStart(2, '0')}`)); bar.value = i + 1; await new Promise(r => setTimeout(r)); }
    } catch (e) { if (id !== run) return; slot.replaceChildren(h('p', {}, `${e.message}. `), h('button', { class: 'btn', type: 'button', onclick: () => { width = 1080; type = 'image/jpeg'; prepare(); } }, 'Try the standard size')); return; }
    const batches = []; for (let i = 0; i < files.length; i += 10) batches.push(files.slice(i, i + 10));
    let left = batches.length;
    const btns = batches.map((b, i) => h('button', { type: 'button', class: 'btn primary wide', dataset: { save: i }, onclick: async e => {
      const el = e.currentTarget; let r; try { r = await saveFiles(b); } catch (err) { toast(err.message); return; }
      if (r === 'cancelled' || dead) return; if (!el.dataset.done) { el.dataset.done = 1; left--; } el.classList.remove('primary'); el.replaceChildren(icon('check'), batches.length > 1 ? `Saved ${i * 10 + 1} to ${i * 10 + b.length}` : 'Saved');
      if (!left) { s.close(); howTo(doc, total, onCaption, bank); }
    } }, icon('download'), batches.length > 1 ? `Save photos ${i * 10 + 1} to ${i * 10 + b.length}` : `Save ${plural(b.length, 'photo')}`));
    // Photos that vanished or can't be opened since the editor loaded: say so before anything is saved.
    const lost = miss.size ? h('p', { class: 'st-warn small', role: 'status' }, icon('triangle-alert'), h('span', {}, `A photo on slide ${[...miss].join(', ')} could not be opened, so its space is blank. Go back and replace it.`)) : '';
    slot.replaceChildren(lost, h('p', { class: 'row small' }, icon('check'), `Ready. ${(files.reduce((n, f) => n + f.size, 0) / 1e6).toFixed(1)} MB in all.`), ...btns, h('p', { class: 'quiet small' }, matchMedia('(pointer:coarse)').matches ? 'Choose Save Images in the menu that opens.' : 'Files are numbered in posting order.'));
  }
  prepare(); return s;
}
/** Caption box that saves itself with the draft. */
export function captionField(doc, onCaption) {
  const cap = h('textarea', { rows: 4, value: doc.caption || '', placeholder: 'Where was this? What was happening?', oninput: () => { doc.caption = cap.value; onCaption?.(); } });
  return [h('label', { class: 'field' }, h('span', {}, 'Caption'), cap), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(cap.value); toast('Caption copied'); } catch { cap.select(); toast('Press and hold the text to copy it'); } } }, icon('copy'), 'Copy caption'), h('span', { class: 'quiet small' }, 'Saved with this draft.'))];
}
export function howTo(doc, total, onCaption, bank) {
  // A phone's photo picker shows no file names, so show the slides themselves, numbered in the order to tap them.
  const split = doc.mode === 'split', story = doc.ratio === '9:16', phone = matchMedia('(pointer:coarse)').matches, all = slidesOf(doc); if (split) all.reverse();
  const order = phone && total > 1 ? h('ol', { class: 'st-tap', 'aria-label': 'Order to choose them in' }, all.map((x, i) => h('li', {}, mini(x.section, x.part, RATIOS[doc.ratio], 56, bank), h('b', {}, i + 1)))) : null;
  const steps = split ? ['This adds 3 posts to your followers\' feeds, one after another.', phone ? 'Post them one at a time, in the order shown here. The right side goes first.' : 'Post lineup-03 first, then lineup-02, then lineup-01.', 'On your profile they line up as one wide picture. Your next posts will shift it unless you post three at a time.']
    : story ? ['Open Instagram, start a story and ' + (total === 1 ? 'choose the photo.' : phone ? 'tap the photos in the order shown here.' : 'choose the photos in order, starting with lineup-01.'), 'Pinch out if Instagram zooms in, so nothing is cut off.']
      : ['Open Instagram and start a new post.', total > 1 ? phone ? `Tap Select, then tap the ${total} photos in the order shown here.` : `Tap Select, then choose the ${total} photos in order, starting with lineup-01.` : 'Choose the photo.', `Tap the crop button and pick ${doc.ratio} (or Original), so nothing is cut off.`, 'Add your caption and share.'];
  const s = sheet('How to post it', order, h('ol', { class: 'st-steps' }, steps.map(t => h('li', {}, t))), ...captionField(doc, onCaption)); s.closed.then(() => release(s.el));
}
