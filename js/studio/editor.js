// The layout editor. Slides sit side by side, so you can see photos run over the edge between them.
import { h, icon, iconBtn, toast, sheet, pickImages, go, plural } from '../ui.js';
import { context } from '../images.js';
import { getDraft, saveDraft, getPhoto, setEdited } from '../store.js';
import { RATIOS, LAYOUTS, MAX_SLIDES, MAX_PHOTOS, takes, makeSection, rects, photoRect, place, ratioOf, assign, aimSection, heldWork, giveBack, isAuto, slidesOf, slideCount, usedPhotos, uid } from './templates.js';
import { POSTS, compose, orderHelp, slideRange } from './suggest.js';
import { Bank, TYPE, mini, paintNow, textBox, sampleColors, loadType, release } from './render.js';
import { renderIdeas, choosePhotos, importFiles } from './home.js';
import { openExport, captionField } from './export.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const shown = { profile: false, seams: true, safe: true };
const PENCILS = ['#FFFFFF', '#10271C', '#C4122F', '#0A6B3B', '#FFCB1F'];

export async function render(root, { id, query }) {
  if (id === 'new') return renderIdeas(root, (query.get('photos') || '').split(',').filter(Boolean), () => go('/create'));
  const doc = await getDraft(id);
  if (!doc?.sections) { root.append(h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h1', {}, 'This draft is no longer here'), h('p', {}, 'It may have been deleted. Your photos are still in Photos.'), h('a', { class: 'btn primary', href: '#/create' }, 'Go to Create')))); return; }
  doc.photos ||= [...new Set(usedPhotos(doc))]; doc.sections.forEach(s => s.cells.forEach(c => { c.auto = isAuto(c); }));

  const wideMq = matchMedia('(min-width:900px)'), desk = () => wideMq.matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const bank = new Bank(pid => { slides.forEach(s => { if (s.section.cells.some(c => c.photo === pid)) s.fresh = false; }); paintSoon(); });
  let sel = null, swapFrom = null, tool = desk() ? 'layout' : null, scope = 'one', cur = 0, slides = [], sw = 300, sh = 375, dead = false, raf = 0, timer = 0, palette = null;
  const undo = [], redo = [], R = () => RATIOS[doc.ratio], // Crop positions Lineup chose are left out, so finding a face never becomes something to undo.
    snap = () => JSON.stringify({ ratio: doc.ratio, mode: doc.mode, photos: doc.photos, sections: doc.sections }, (k, v) => v?.auto === true ? { ...v, cx: .5, cy: .5 } : v);

  // Frame
  const counter = h('span', { class: 'st-count', 'aria-live': 'polite' }), saved = h('span', { class: 'st-saved quiet small' }, 'Saved');
  const undoB = iconBtn('undo-2', 'Undo', () => step(undo, redo)), redoB = iconBtn('redo-2', 'Redo', () => step(redo, undo));
  const strip = h('div', { class: 'st-scroll', tabindex: '-1' }), panel = h('div', { class: 'st-panel' }), bar = h('div', { class: 'st-bar', role: 'toolbar', 'aria-label': 'Layout tools' }), tray = h('aside', { class: 'st-tray', 'aria-label': 'Photos in this post' });
  const prev = iconBtn('chevron-left', 'Previous slide', () => toSlide(cur - 1)), next = iconBtn('chevron-right', 'Next slide', () => toSlide(cur + 1));
  const stage = h('div', { class: 'st-stage' }, strip, h('div', { class: 'st-nav' }, prev, counter, next));
  const ed = h('div', { class: 'st-ed' }, h('header', { class: 'st-top' }, iconBtn('arrow-left', 'Back to Create', () => go('/create')), h('strong', { class: 'st-name' }, doc.name), saved, undoB, redoB, iconBtn('smartphone', 'Preview as a post', previewPost), h('button', { type: 'button', class: 'btn primary st-save', onclick: async () => { await flush(); if (!dead) openExport(doc, bank, keep); } }, icon('download'), 'Save')), tray, stage, h('div', { class: 'st-dock' }, panel, bar));
  root.append(ed);

  // Saving, undo
  let last = snap(), pending = false;
  const later = () => { pending = true; saved.textContent = 'Saving'; clearTimeout(timer); timer = setTimeout(flush, 600); }, keep = later;
  /** Undo on a message takes back only that change, so the message goes as soon as anything else changes. */
  let offer = null; const dropOffer = () => { offer?.remove(); offer = null; };
  function undoToast(text) { dropOffer(); const mark = last; toast(text, { action: 'Undo', onAction: () => { offer = null; if (!dead && last === mark && snap() === mark) step(undo, redo); } }); offer = document.getElementById('toasts')?.lastElementChild; }
  function commit() { const now = snap(); if (now === last) return; dropOffer(); undo.push(last); if (undo.length > 80) undo.shift(); redo.length = 0; last = now; later(); marks(); }
  async function flush() { clearTimeout(timer); if (!pending) return; pending = false; try { await saveDraft(doc); if (!pending) saved.textContent = 'Saved'; } catch { pending = true; saved.textContent = 'Not saved'; toast('This device is out of space, so the draft was not saved'); } }
  function step(from, to) { commit(); if (!from.length) return; dropOffer(); to.push(last); last = from.pop(); Object.assign(doc, JSON.parse(last)); sel = swapFrom = null; ed.classList.remove('swapping'); later(); build(); }
  function marks() { undoB.disabled = !undo.length; redoB.disabled = !redo.length; }

  // Finding things
  const here = () => slides[cur]?.section || doc.sections[0], find = () => { if (!sel) return null; for (const s of doc.sections) { const o = (sel.type === 'cell' ? s.cells : s.texts).find(x => x.id === sel.id); if (o) return { s, o }; } return null; };
  const unused = () => { const u = new Set(usedPhotos(doc)); return doc.photos.filter(p => !u.has(p)); };
  const room = n => { if (slideCount(doc) + n <= MAX_SLIDES) return true; toast(`Instagram allows ${MAX_SLIDES} slides in a post. Remove one first.`); return false; };
  const asPhoto = pid => bank.rec(pid) ? { ...bank.rec(pid), id: pid } : { id: pid, w: 4, h: 5 };

  // Drawing
  function measure() {
    const w = strip.clientWidth, hh = strip.clientHeight, k = R().h / R().w, side = desk() ? 150 : 44;
    sw = Math.max(120, Math.floor(Math.min(w - side, (hh - (desk() ? 48 : 20)) / k, desk() ? w * .68 : 640))); sh = Math.round(sw * k);
  }
  const aimAll = section => (section ? [section] : doc.sections).forEach(s => aimSection(s, doc.ratio, pid => bank.rec(pid)));
  /** Find faces in the background, then settle the crops nobody has moved. */
  const seeFaces = () => { doc.faces ||= {}; bank.look(doc.photos, doc.faces).then(found => { if (dead) return; if (found) { touch(); if (!sel && desk()) drawPanel(); } later(); }); };
  function build() {
    measure(); release(strip); aimAll(); slides = []; const pad = Math.max(0, (strip.clientWidth - sw) / 2); let n = 0;
    strip.replaceChildren(h('div', { class: 'st-row', style: { paddingInline: pad + 'px' } }, doc.sections.map((section, si) => {
      const cv = Array.from({ length: section.span }, (_, part) => { const c = h('canvas', { style: { width: sw + 'px', height: sh + 'px' }, 'aria-hidden': 'true' }); slides.push({ section, part, c, fresh: false }); n++; return h('div', { class: 'st-slide', style: { width: sw + 'px', height: sh + 'px' } }, c); });
      const ov = h('div', { class: 'st-ov' }); section.cells.forEach((c, i) => ov.append(cellBtn(section, c, i, n - section.span + 1))); section.texts.forEach(t => ov.append(textBtn(section, t)));
      ov.append(...guidesFor(section, si)); const el = h('section', { class: 'st-sec', 'aria-label': section.span > 1 ? `Slides ${n - section.span + 1} to ${n}` : `Slide ${n}`, style: { width: section.span * sw + 'px', height: sh + 'px' } }, cv, ov); el.dataset.id = section.id; position(section, el); return el;
    })));
    grip = null; strip.classList.remove('gripping'); cur = clamp(cur, 0, slides.length - 1); jump(); marks(); refresh(); paintSoon();
  }
  const secEl = s => strip.querySelector(`[data-id="${s.id}"]`);
  function position(section, el = secEl(section)) {
    if (!el) return; const rs = rects(section, sw, sh);
    section.cells.forEach((c, i) => { const b = el.querySelector(`[data-cell="${c.id}"]`), r = rs[i]; if (b) Object.assign(b.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', transform: r.rot ? `rotate(${r.rot}deg)` : '' }); });
    section.texts.forEach(t => { const b = el.querySelector(`[data-text="${t.id}"]`), q = textBox(t, sw, sh); if (b) Object.assign(b.style, { left: q.x - 6 + 'px', top: q.y - 6 + 'px', width: q.w + 12 + 'px', height: q.h + 12 + 'px' }); });
  }
  function guidesFor(section, si) {
    const out = [], pc = v => v * 100 + '%', one = 1 / section.span, k = R().w / R().h;
    if (shown.seams) for (let i = 1; i < section.span; i++) out.push(h('i', { class: 'st-seam', style: { left: pc(i * one) } }));
    if (shown.profile && si === 0 && doc.ratio !== '9:16') { const side = k > .75 ? (1 - .75 / k) / 2 : 0, tb = k < .75 ? (1 - k / .75) / 2 : 0; if (side) out.push(h('i', { class: 'st-crop l', style: { width: pc(side * one) } }), h('i', { class: 'st-crop r', style: { left: pc((1 - side) * one), width: pc(side * one) } })); else if (tb) out.push(h('i', { class: 'st-crop', style: { height: pc(tb), width: pc(one) } })); }
    if (shown.safe && doc.ratio === '9:16') for (let i = 0; i < section.span; i++) out.push(h('i', { class: 'st-safe', style: { left: pc(i * one), width: pc(one), top: 0, height: '14%' } }, 'Instagram covers this'), h('i', { class: 'st-safe b', style: { left: pc(i * one), width: pc(one), top: '65%', height: '35%' } }, 'Keep words above this line'));
    return out;
  }
  function touch(section) { aimAll(section); slides.forEach(s => { if (!section || s.section === section) s.fresh = false; }); if (section) position(section); else doc.sections.forEach(s => position(s)); paintSoon(); }
  function paintSoon() { if (!raf && !dead) raf = requestAnimationFrame(paint); }
  function paint() {
    raf = 0; if (dead) return; const dpr = Math.min(2, devicePixelRatio || 1), reach = Math.max(2, Math.ceil(strip.clientWidth / sw / 2) + 1), W = Math.round(sw * dpr), H = Math.round(sh * dpr);
    slides.forEach((s, i) => {
      if (Math.abs(i - cur) > reach) { if (s.c.width > 1) { s.c.width = s.c.height = 1; s.fresh = false; } return; }
      if (s.fresh && s.c.width === W) return; if (s.c.width !== W || s.c.height !== H) { s.c.width = W; s.c.height = H; }
      const px = {}; if (Math.abs(i - cur) <= 1) rects(s.section, W, H).forEach((r, j) => { const c = s.section.cells[j]; if (c.photo) px[c.photo] = Math.max(px[c.photo] || 0, Math.max(r.w, r.h) * c.zoom); });
      paintNow(context(s.c), s.section, s.part, W, H, pid => bank.get(pid, px[pid]), { empty: true }); s.fresh = true;
    });
  }
  const leftOf = i => { const s = slides[i]; return s ? secEl(s.section).offsetLeft + s.part * sw - (strip.clientWidth - sw) / 2 : 0; };
  function jump() { strip.scrollLeft = leftOf(cur); count(); }
  function toSlide(i) { i = clamp(i, 0, slides.length - 1); strip.scrollTo({ left: leftOf(i), behavior: calm ? 'auto' : 'smooth' }); }
  function count() { counter.textContent = `${cur + 1} of ${slides.length}`; prev.disabled = cur === 0; next.disabled = cur === slides.length - 1; }
  strip.addEventListener('scroll', () => {
    const mid = strip.scrollLeft; let best = 0, d = Infinity; slides.forEach((_, i) => { const x = Math.abs(leftOf(i) - mid); if (x < d) { d = x; best = i; } });
    if (best !== cur) { const was = here(); cur = best; count(); slides.forEach((s, i) => { if (Math.abs(i - cur) <= 1) s.fresh = false; }); paintSoon(); if (was !== here() && !sel) refresh(); }
  }, { passive: true });

  // Cells. While one finger holds the selected photo, a second finger anywhere on the stage joins in, so small photos can be pinched too.
  let grip = null;
  strip.addEventListener('pointerdown', e => { if (!grip || e.target === grip.b) return; e.stopPropagation(); e.preventDefault(); grip.join(e); }, true);
  function cellBtn(section, c, i, no) {
    const has = c.photo && bank.has(c.photo), gone = c.photo && !has;
    const b = h('button', { type: 'button', class: 'st-cell' + (has ? '' : ' none'), 'aria-pressed': 'false', 'aria-label': has ? `Slide ${no + Math.floor(c.x)}, photo ${i + 1} of ${section.cells.length}` : `Slide ${no + Math.floor(c.x)}, empty space ${i + 1}. Choose a photo`, dataset: { cell: c.id } }, has ? null : h('span', {}, icon('plus'), section.cells.length < 7 ? (gone ? 'Photo missing. Replace' : 'Add photo') : null));
    let pts = new Map(), was = false, moved = false, start = null, target = null;
    const dims = () => { const p = bank.rec(c.photo), r = rects(section, sw, sh)[section.cells.indexOf(c)], q = photoRect(c, r); return p && { ...place(c, p.w, p.h, q.w, q.h), rot: r.rot }; };
    const hold = () => { const a = [...pts.values()], d = dims(); if (d) start = { x: a[0].x, y: a[0].y, cx: d.cx, cy: d.cy, zoom: c.zoom, gap: a[1] ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0 }; };
    b.addEventListener('pointerdown', e => {
      was = sel?.id === c.id; moved = false; if (!has || swapFrom || e.button) return; if (e.pointerType === 'mouse' && !was) select({ type: 'cell', id: c.id }); else if (!was) return;
      join(e);
    });
    const join = e => { if (pts.size > 1) return; try { b.setPointerCapture(e.pointerId); } catch { /* the finger already lifted */ } pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); hold(); grip = { b, join }; strip.classList.add('gripping'); };
    b.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !start) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const a = [...pts.values()], d = dims(); if (!d) return;
      if (a.length > 1 && start.gap) { moved = true; c.auto = false; c.zoom = clamp(start.zoom * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / start.gap, 1, 5); syncZoom(c); touch(section); return; }
      const dx = a[0].x - start.x, dy = a[0].y - start.y; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
      const over = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList?.contains('st-cell')), t = over && over !== b ? over : null;
      if (t !== target) { target?.classList.remove('drop'); target = t; target?.classList.add('drop'); }
      const q = d.rot * Math.PI / 180, rx = dx * Math.cos(q) + dy * Math.sin(q), ry = dy * Math.cos(q) - dx * Math.sin(q);
      if (!target) c.auto = false;
      c.cx = target ? start.cx : start.cx - rx / d.dw; c.cy = target ? start.cy : start.cy - ry / d.dh; const k = dims(); c.cx = k.cx; c.cy = k.cy; touch(section);
    });
    const end = e => { if (!pts.delete(e.pointerId)) return; if (pts.size) return hold(); grip = null; strip.classList.remove('gripping'); start = null; const t = target; target = null; t?.classList.remove('drop'); if (t && e.type === 'pointerup') return swap(c.id, t.dataset.cell); if (moved) commit(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    b.addEventListener('click', () => { if (moved) { moved = false; return; } if (swapFrom) return swap(swapFrom, c.id); if (!has) { select({ type: 'cell', id: c.id }); return replacePhoto(); } select(was || (sel?.id === c.id && !pts.size && was) ? null : { type: 'cell', id: c.id }); was = sel?.id === c.id; });
    b.addEventListener('wheel', e => { if (sel?.id !== c.id || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return; e.preventDefault(); c.auto = false; c.zoom = clamp(c.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .002)), 1, 5); syncZoom(c); touch(section); clearTimeout(b.t); b.t = setTimeout(commit, 300); }, { passive: false });
    b.addEventListener('dragover', e => { e.preventDefault(); b.classList.add('drop'); }); b.addEventListener('dragleave', () => b.classList.remove('drop'));
    b.addEventListener('drop', async e => { e.preventDefault(); e.stopPropagation(); b.classList.remove('drop'); const pid = e.dataTransfer.getData('text/lineup'); if (pid) return put(c, pid); const ids = await bringIn(imagesIn(e.dataTransfer)); if (ids[0]) put(c, ids[0]); });
    return b;
  }
  const reset = pid => ({ photo: pid, zoom: 1, cx: .5, cy: .5, auto: true, turn: 0, flip: false });
  function put(c, pid) { Object.assign(c, reset(pid)); commit(); build(); }
  function swap(a, b) {
    const all = doc.sections.flatMap(s => s.cells), x = all.find(c => c.id === a), y = all.find(c => c.id === b); swapFrom = null; ed.classList.remove('swapping'); if (!x || !y || x === y) return refresh();
    const take = ({ photo, turn, flip, zoom, cx, cy, auto }) => ({ photo, turn, flip, zoom, cx, cy, auto }), p = take(x), q = take(y); Object.assign(x, q); Object.assign(y, p); sel = { type: 'cell', id: b }; commit(); build(); undoToast('Photos swapped');
  }
  async function replacePhoto() { const f = find(); if (!f) return; const [pid] = await choosePhotos({ title: 'Choose a photo', single: true }); if (!pid || dead) return; await know([pid]); put(f.o, pid); }
  async function know(ids) { const fresh = ids.filter(x => !bank.has(x)); await bank.add(await Promise.all(fresh.map(getPhoto))); for (const x of ids) if (bank.has(x) && !doc.photos.includes(x)) doc.photos.push(x); palette = null; seeFaces(); }
  const imagesIn = dt => [...(dt?.files || [])].filter(f => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
  async function bringIn(files) { if (!files.length) return []; saved.textContent = 'Adding photos'; const ids = await importFiles(files.slice(0, MAX_PHOTOS)); await know(ids); saved.textContent = 'Saved'; commit(); refresh(); return ids; }
  async function addPhotos() { const ids = await choosePhotos({ title: 'Add photos' }); if (!ids.length || dead) return; await know(ids); fillEmpty(ids); }
  function fillEmpty(ids) { const free = ids.filter(x => !usedPhotos(doc).includes(x)), holes = doc.sections.flatMap(s => s.cells).filter(c => !c.photo || !bank.has(c.photo)); let n = 0; for (const c of holes) { if (!free.length) break; Object.assign(c, reset(free.shift())); n++; } commit(); build(); toast(n && !free.length ? 'Photos added' : `${plural(free.length, 'photo')} waiting in Photos`); }
  function usePhoto(pid) {
    const f = sel?.type === 'cell' && find(); if (f) return put(f.o, pid);
    const hole = here().cells.find(c => !c.photo || !bank.has(c.photo)); if (hole) return put(hole, pid);
    if (room(1)) insert(makeSection('single', [asPhoto(pid)], doc.ratio));
  }
  function insert(section, after = doc.sections.indexOf(here())) { doc.sections.splice(after + 1, 0, section); cur = doc.sections.slice(0, after + 1).reduce((n, s) => n + s.span, 0); sel = null; commit(); build(); }
  function dropSection() { const s = here(), i = doc.sections.indexOf(s); if (doc.sections.length === 1) return toast('A post needs at least one slide'); doc.sections.splice(i, 1); sel = null; commit(); build(); undoToast(s.span > 1 ? `${s.span} joined slides removed` : 'Slide removed'); }
  function moveSection(d) { const i = doc.sections.indexOf(here()), j = i + d; if (j < 0 || j >= doc.sections.length) return; const [s] = doc.sections.splice(i, 1); doc.sections.splice(j, 0, s); cur = doc.sections.slice(0, j).reduce((n, x) => n + x.span, 0); commit(); build(); }
  function removeSel() { const f = find(); if (!f) return; if (sel.type === 'text') f.s.texts = f.s.texts.filter(t => t !== f.o); else Object.assign(f.o, reset(null)); sel = null; commit(); build(); undoToast('Removed'); }
  const isPick = (s, i) => doc.sections[i - 1]?.deco === 'marked' && s.layout === 'single';
  /** Every placed photo, repeats included, leaving out the pick that copies the circled one. */
  const slotted = () => doc.sections.flatMap((s, i) => isPick(s, i) ? [] : s.cells.map(c => c.photo).filter(Boolean));
  /** Pour photos through the slides in a new order, keeping every layout. */
  function refill(ids) { const held = heldWork(doc.sections), q = ids.slice(), k = R().h / R().w; doc.sections.forEach((s, i) => { const before = doc.sections[i - 1]; if (isPick(s, i)) { Object.assign(s.cells[0], reset(before.cells[before.mark]?.photo ?? null)); return; } const got = s.cells.map(() => asPhoto(q.shift() ?? null)), raw = s.cells.map(c => [c.x, c.y, c.w, c.h]); (s.layout === 'marked' || s.layout === 'film' ? got : assign(got, raw, k)).forEach((p, j) => Object.assign(s.cells[j], reset(p.id))); }); giveBack(doc.sections, held); sel = null; commit(); build(); }

  // Text
  function textBtn(section, t) {
    const b = h('button', { type: 'button', class: 'st-text', 'aria-pressed': 'false', 'aria-label': `Text: ${t.text}`, dataset: { text: t.id } }); let from = null, moved = false, was = false;
    b.addEventListener('pointerdown', e => { was = sel?.id === t.id; moved = false; if (e.button) return; if (!was && e.pointerType !== 'mouse') return; if (!was) select({ type: 'text', id: t.id }); b.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, tx: t.x, ty: t.y }; });
    b.addEventListener('pointermove', e => { if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; moveText(section, t, from.tx + dx / sw, from.ty + dy / sh); });
    const end = () => { if (from && moved) { commit(); refresh(); } from = null; }; b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    b.addEventListener('click', () => { if (moved) return; if (was) panel.querySelector('textarea')?.focus(); else select({ type: 'text', id: t.id }); });
    return b;
  }
  function moveText(s, t, x, y) { const q = textBox(t, sw, sh), w = q.w / sw, hh = q.h / sh, part = clamp(Math.floor(x + w / 2), 0, s.span - 1); if (Math.abs(x + w / 2 - part - .5) < .012) x = part + .5 - w / 2; t.x = clamp(x, 0, Math.max(0, s.span - w)); t.y = clamp(y, 0, Math.max(0, 1 - hh)); touch(s); }
  function addText() { const slide = slides[cur], s = slide.section, t = { id: uid(), text: 'Your words', x: .5, y: doc.ratio === '9:16' ? .2 : .1, w: .84, size: .1, color: '#FFFFFF', align: 'center', style: 'headline' }; t.x = slide.part + .5 - textBox(t, sw, sh).w / sw / 2; t.color = inkFor(slide, t); s.texts.push(t); sel = { type: 'text', id: t.id }; commit(); build(); const a = panel.querySelector('textarea'); a?.focus(); a?.select(); }
  /** White or dark words, whichever reads better on what is under them. */
  function inkFor(slide, t) { try { const k = slide.c.width / sw, q = textBox(t, sw, sh), d = context(slide.c).getImageData((q.x - slide.part * sw) * k, q.y * k, Math.max(1, q.w * k), Math.max(1, q.h * k)).data; let sum = 0, n = 0; for (let i = 0; i < d.length; i += 64) { sum += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; n++; } return sum / n > 150 ? '#17252E' : '#FFFFFF'; } catch { return '#FFFFFF'; } }
  function textWarning(t) { const q = textBox(t, sw, sh), x1 = q.x / sw, x2 = x1 + q.w / sw, y1 = q.y / sh, y2 = y1 + q.h / sh, p = Math.floor(x1 + .001); if (Math.floor(x2 - .001) > p) return 'These words run over a slide edge and will be split.'; if (doc.ratio === '9:16' && (y1 < .14 || y2 > .65)) return 'Instagram\'s own buttons can cover this. Move it between the two lines.'; if (x1 - p < .035 || p + 1 - x2 < .035) return 'Close to the edge. The profile grid may cut it off.'; return ''; }

  // Selection and panels
  function select(what) { sel = what; refresh(); }
  function refresh() {
    if (sel && !find()) sel = null;
    strip.querySelectorAll('.st-cell,.st-text').forEach(b => { const on = !!sel && (b.dataset.cell === sel.id || b.dataset.text === sel.id); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
    ed.classList.toggle('has-sel', !!sel); drawBar(); drawPanel(); drawTray();
  }
  const TOOLS = [['layout', 'layout-grid', 'Layout'], ['style', 'palette', 'Style'], ['text', 'type', 'Text'], ['photos', 'images', 'Photos'], ['slides', 'layers', 'Slides'], ['guides', 'eye', 'Guides']];
  const act = (ic, label, fn, props = {}) => h('button', { type: 'button', class: 'st-tool', onclick: fn, ...props }, icon(ic), h('span', {}, label));
  function cellActions() {
    const { s, o: c } = find(), now = fn => () => { fn(); commit(); touch(s); refresh(); }; if (!c.photo || !bank.has(c.photo)) return [act('replace', 'Choose photo', replacePhoto)];
    return [act('replace', 'Replace', replacePhoto), act('move', swapFrom ? 'Tap another' : 'Swap', () => { swapFrom = swapFrom ? null : c.id; ed.classList.toggle('swapping', !!swapFrom); drawBar(); drawPanel(); if (swapFrom) toast('Tap the photo to swap with'); }, { 'aria-pressed': String(!!swapFrom) }), act('rotate-cw', 'Turn', now(() => { const x = c.flip ? 1 - c.cx : c.cx, nx = 1 - c.cy; c.auto = false; c.turn = (c.turn + 1) % 4; c.cx = c.flip ? 1 - nx : nx; c.cy = x; })), act('flip-horizontal', 'Flip', now(() => { c.auto = false; c.flip = !c.flip; c.cx = 1 - c.cx; }), { 'aria-pressed': String(c.flip) }),
      act(c.fit === 'cover' ? 'smartphone' : 'crop', c.fit === 'cover' ? 'Show all' : 'Fill space', now(() => { c.fit = c.fit === 'cover' ? 'contain' : 'cover'; c.zoom = 1; })),
      s.deco === 'marked' ? act('pencil', 'Circle this', now(() => { s.mark = s.cells.indexOf(c); const after = doc.sections[doc.sections.indexOf(s) + 1]; if (after?.layout === 'single') { Object.assign(after.cells[0], reset(c.photo)); touch(after); } })) : null,
      act('sparkles', 'Edited copy', editedCopy), act('trash-2', 'Remove', removeSel)].filter(Boolean);
  }
  async function editedCopy() {
    const { o: c } = find(); const s = sheet('Use an edited version', h('p', {}, 'Edited this photo in another app? Choose the finished file. It takes this photo\'s place everywhere and keeps your crop. The original stays safe.'), h('button', { type: 'button', class: 'btn primary', onclick: async () => { const [f] = await pickImages({ multiple: false }); if (!f) return; s.close(); try { const rec = await setEdited(c.photo, f); bank.drop(c.photo); await bank.add([rec]); build(); seeFaces(); toast('Edited version in place'); } catch (e) { toast(e.message); } } }, icon('image-plus'), 'Choose the edited file'));
  }
  function drawBar() {
    if (sel?.type === 'cell' && !desk()) return bar.replaceChildren(act('check', 'Done', () => { swapFrom = null; ed.classList.remove('swapping'); select(null); }, { class: 'st-tool done' }), ...cellActions());
    if (sel?.type === 'text' && !desk()) return bar.replaceChildren(act('check', 'Done', () => select(null), { class: 'st-tool done' }), act('trash-2', 'Remove', removeSel));
    bar.replaceChildren(...TOOLS.filter(t => !(desk() && t[0] === 'photos')).map(([k, ic, name]) => act(ic, name, () => { sel = null; tool = tool === k && !desk() ? null : k; refresh(); }, { 'aria-pressed': String(!sel && tool === k) })));
  }
  const seg = (label, opts, get, set) => h('div', { class: 'st-seg-row' }, h('span', { class: 'st-lab' }, label), h('div', { class: 'st-seg', role: 'group', 'aria-label': label }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === get), onclick: () => set(v) }, t))));
  const slider = (label, min, max, stepBy, value, show, oninput) => { const out = h('output', {}, show(value)); return h('label', { class: 'st-range' }, h('span', { class: 'st-lab' }, label), h('input', { type: 'range', min, max, step: stepBy, value, oninput: e => { out.textContent = show(+e.target.value); oninput(+e.target.value); }, onchange: commit }), out); };
  const syncZoom = c => { const i = panel.querySelector('input[data-zoom]'); if (i) { i.value = c.zoom; i.nextSibling.textContent = Math.round(c.zoom * 100) + '%'; } };
  const targets = () => scope === 'all' ? doc.sections : [here()];
  const scopeSeg = () => seg('Change', [['one', here().span > 1 ? 'These slides' : 'This slide'], ['all', 'Whole post']], scope, v => { scope = v; drawPanel(); });
  let wasKey = '';
  function drawPanel() {
    const key = sel ? sel.type : tool, top = key + scope === wasKey ? panel.scrollTop : 0, sideways = key + scope === wasKey ? panel.querySelector('.st-minis')?.scrollLeft : 0; wasKey = key + scope;
    const make = { cell: cellPanel, text: textPanel, layout: layoutPanel, style: stylePanel, photos: () => trayParts(), slides: slidesPanel, guides: guidesPanel }[sel ? sel.type : tool === 'text' ? 'addText' : tool];
    const parts = make ? make() : tool === 'text' && !sel ? [h('p', { class: 'small' }, 'Add words on this slide, then drag them where you want.'), h('button', { type: 'button', class: 'btn primary', onclick: addText }, icon('plus'), 'Add text')] : [];
    const open = parts.length > 0, change = panel.hidden === open; panel.hidden = !open; release(panel); panel.replaceChildren(...parts.flat().filter(Boolean)); panel.scrollTop = top; const m = panel.querySelector('.st-minis'); if (m && sideways) m.scrollLeft = sideways; if (change) resized();
  }
  function cellPanel() {
    const { s, o: c } = find(), p = bank.rec(c.photo); if (!p) return desk() ? [h('div', { class: 'st-acts' }, cellActions())] : [];
    const z = slider('Zoom', 1, 5, .01, c.zoom, v => Math.round(v * 100) + '%', v => { c.auto = false; c.zoom = v; touch(s); }); z.querySelector('input').dataset.zoom = 1;
    const q = photoRect(c, rects(s, R().w, R().h)[s.cells.indexOf(c)]), soft = place(c, p.w, p.h, q.w, q.h).scale > 1.15;
    return [desk() ? h('h2', {}, 'Photo') : null, z, soft ? h('p', { class: 'st-warn small' }, icon('triangle-alert'), h('span', {}, 'This photo is small, so it may look soft here. Zoom out or use a smaller space.')) : h('p', { class: 'quiet small' }, desk() ? 'Drag to move the photo inside its space. Drag it onto another photo to swap them.' : 'Drag to move it. Pinch to zoom. Drag onto another photo to swap.'), desk() ? h('div', { class: 'st-acts' }, cellActions()) : null];
  }
  function textPanel() {
    const { s, o: t } = find(), warn = h('p', { class: 'st-warn small', 'aria-live': 'polite' }), check = () => { const w = textWarning(t); warn.hidden = !w; warn.replaceChildren(icon('triangle-alert'), h('span', {}, w)); }; const live = () => { const q = textBox(t, sw, sh); t.x = clamp(t.x, 0, Math.max(0, s.span - q.w / sw)); t.y = clamp(t.y, 0, Math.max(0, 1 - q.h / sh)); touch(s); check(); }; check();
    const mid = fn => { const b = textBox(t, sw, sh), c = t.x + b.w / sw / 2; fn(); t.x = c - textBox(t, sw, sh).w / sw / 2; live(); };
    return [h('textarea', { rows: 2, value: t.text, 'aria-label': 'Words', oninput: e => mid(() => { t.text = e.target.value; }), onchange: () => { if (!t.text.trim()) return removeSel(); commit(); } }), warn,
      seg('Type', Object.entries(TYPE).map(([k, v]) => [k, v.name]), t.style, v => { mid(() => { t.style = v; }); commit(); drawPanel(); }), slider('Size', .03, .3, .005, t.size, v => Math.round(v * 100) + '', v => mid(() => { t.size = v; })),
      seg('Line up', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], t.align, v => { t.align = v; live(); commit(); drawPanel(); }), swatches('Color', [...PENCILS, ...colors().slice(0, 3)], t.color, v => { t.color = v; live(); }), desk() ? h('button', { type: 'button', class: 'btn danger', onclick: removeSel }, icon('trash-2'), 'Remove text') : null];
  }
  const colors = () => { if (!palette) { palette = []; for (const pid of [...new Set([...here().cells.map(c => c.photo), ...doc.photos])].slice(0, 3)) { const img = bank.get(pid); if (img) palette.push(...sampleColors(img, 3)); } } return palette.slice(0, 6); };
  function swatches(label, list, value, set, extra = []) {
    const pick = v => { set(v); commit(); drawPanel(); }; return h('div', { class: 'st-seg-row' }, h('span', { class: 'st-lab' }, label), h('div', { class: 'st-sw', role: 'group', 'aria-label': label }, extra, list.map(c => h('button', { type: 'button', 'aria-label': `Color ${c}`, 'aria-pressed': String(value === c), style: { '--c': c }, onclick: () => pick(c) })), h('label', { class: 'st-custom', title: 'Any color' }, icon('plus'), h('input', { type: 'color', 'aria-label': 'Pick any color', value: /^#/.test(value || '') ? value : '#8899AA', oninput: e => set(e.target.value), onchange: e => pick(e.target.value) }))));
  }
  function stylePanel() {
    const s = here().style, all = fn => { targets().forEach(x => fn(x.style, x)); touch(); }, pc = v => (v * 100).toFixed(1).replace('.0', '') + '%', bgB = (type, name) => h('button', { type: 'button', class: 'bg-' + type, 'aria-label': name, title: name, 'aria-pressed': String(s.bg.type === type), onclick: () => { all(q => { q.bg = { type }; }); commit(); drawPanel(); } }, type === 'blur' ? icon('images') : null);
    return [scopeSeg(), slider('Space between', 0, .04, .001, s.gutter, pc, v => all(q => { q.gutter = v; })), slider('Border', 0, .15, .005, s.margin, pc, v => all(q => { q.margin = v; })), slider('Round corners', 0, .1, .002, s.radius, pc, v => all(q => { q.radius = v; })),
      here().free ? h('p', { class: 'quiet small' }, 'This layout sets its own border.') : null,
      swatches('Background', colors(), s.bg.color, v => all(q => { q.bg = { type: 'color', color: v }; }), [bgB('white', 'White'), bgB('black', 'Black'), bgB('blur', 'Blurred photo')])];
  }
  function layoutPanel() {
    const ratioRow = h('div', { class: 'chips st-ratios', role: 'group', 'aria-label': 'Shape' }, Object.entries(RATIOS).map(([k, r]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(doc.ratio === k), title: r.note, onclick: () => setRatio(k) }, h('i', { class: 'st-shape', style: { aspectRatio: `${r.w}/${r.h}` } }), k === '9:16' ? 'Story' : k)));
    const w = 74, s = here(), minis = [];
    const add = (section, part, name, sub, on, fn) => minis.push(h('button', { type: 'button', class: 'st-mini', 'aria-pressed': String(on), onclick: fn }, h('span', { class: 'st-mini-pic' }, mini(section, part, R(), w, bank), section.span > 1 ? mini(section, 1, R(), w, bank) : null), h('span', {}, name), sub ? h('small', { class: 'quiet' }, sub) : null));
    if (scope === 'all') {
      const ps = doc.photos.filter(x => bank.has(x)).map(asPhoto);
      for (const id of Object.keys(POSTS)) { const d = compose(id, ps, doc.ratio); if (!d) continue; const r0 = RATIOS[d.ratio]; minis.push(h('button', { type: 'button', class: 'st-mini', onclick: () => apply(d) }, h('span', { class: 'st-mini-pic' }, slidesOf(d).slice(0, 2).map(x => mini(x.section, x.part, r0, w, bank))), h('span', {}, POSTS[id].name), h('small', { class: 'quiet' }, d.mode === 'split' ? 'Adds 3 posts' : plural(slideCount(d), 'slide')))); }
      const n = ps.length, rg = slideRange(n), now = clamp(slideCount(doc), rg.min, rg.max), num = n >= 5 ? h('label', { class: 'st-range' }, h('span', { class: 'st-lab' }, 'Slides'), h('input', { type: 'range', min: rg.min, max: rg.max, value: now, oninput: e => { e.target.nextSibling.textContent = e.target.value; }, onchange: e => { const d = compose('mix', ps, doc.ratio, +e.target.value); if (d) apply(d); } }), h('output', {}, now)) : null;
      return [scopeSeg(), ratioRow, num, h('div', { class: 'st-minis' }, minis)];
    }
    const own = s.cells.map(c => c.photo).filter(Boolean), pool = [...own, ...unused().filter(p => !own.includes(p))], n = s.cells.length;
    const opts = Object.keys(LAYOUTS).map(id => { const ok = Array.from({ length: 20 }, (_, i) => i + 1).filter(k => takes(id, k)), k = ok.includes(own.length) ? own.length : ok.reduce((a, b) => Math.abs(b - own.length) < Math.abs(a - own.length) ? b : a); return { id, k }; }).sort((a, b) => (a.k === own.length ? 0 : 1) - (b.k === own.length ? 0 : 1) || a.k - b.k);
    for (const { id, k } of opts) {
      const made = makeSection(id, Array.from({ length: k }, (_, i) => asPhoto(pool[i] ?? null)), doc.ratio);
      add(made, 0, LAYOUTS[id].name, made.span > 1 ? `${made.span} slides` : plural(k, 'photo'), s.layout === id && n === k, () => { if (made.span > s.span && !room(made.span - s.span)) return; made.texts = s.texts.map(t => ({ ...t, x: Math.min(t.x, made.span - .1) })); giveBack([made], heldWork([s])); doc.sections[doc.sections.indexOf(s)] = made; commit(); build(); const out = own.length - k; if (out > 0) toast(`${plural(out, 'photo')} moved to Photos, not deleted`); });
    }
    const pano = s.layout === 'pano' ? seg('Slides across', [2, 3, 4, 5].map(v => [v, String(v)]), s.span, v => { if (v > s.span && !room(v - s.span)) return; const m = makeSection('pano', [asPhoto(s.cells[0].photo)], doc.ratio, { slides: v, style: s.style }); m.texts = s.texts.filter(t => t.x < v - .1); doc.sections[doc.sections.indexOf(s)] = m; if (v !== 3 && doc.mode === 'split') doc.mode = 'post'; commit(); build(); }) : null;
    return [scopeSeg(), ratioRow, pano, doc.mode === 'split' ? h('p', { class: 'st-warn small' }, icon('info'), h('span', {}, 'Profile split adds 3 posts to your followers\' feeds. Post number 3 first, then 2, then 1.')) : null, h('div', { class: 'st-minis' }, minis)];
  }
  function apply(d) {
    // Words and any crops you set come along to the new layout.
    giveBack(d.sections, heldWork(doc.sections)); const to = slidesOf(d); let at = 0;
    for (const s of doc.sections) { for (const t of s.texts) { const part = clamp(Math.floor(t.x + textBox(t, sw, sh).w / sw / 2), 0, s.span - 1), goal = to[Math.min(at + part, to.length - 1)]; goal.section.texts.push({ ...t, x: t.x - part + goal.part }); } at += s.span; }
    doc.sections = d.sections; doc.ratio = d.ratio; doc.mode = d.mode; cur = 0; sel = null; commit(); build();
  }
  function setRatio(k) {
    if (doc.ratio === k) return; doc.ratio = k; if (doc.mode === 'split' && k !== '3:4') doc.mode = 'post'; const r = R().h / R().w;
    for (const s of doc.sections) if (s.layout === 'rows') LAYOUTS.rows.cells(s.cells.length, s.cells.map(c => ratioOf(asPhoto(c.photo))), r).forEach(([x, y, w, hh], i) => Object.assign(s.cells[i], { x, y, w, h: hh }));
    commit(); build(); toast(RATIOS[k].note);
  }
  function slidesPanel() {
    const s = here(), i = doc.sections.indexOf(s); let n = 0;
    return [h('div', { class: 'st-minis slides' }, doc.sections.map(x => { const at = n; n += x.span; return h('button', { type: 'button', class: 'st-mini', 'aria-pressed': String(x === s), onclick: () => toSlide(at) }, h('span', { class: 'st-mini-pic' }, Array.from({ length: Math.min(3, x.span) }, (_, p) => mini(x, p, R(), 58, bank))), h('span', {}, x.span > 1 ? `${at + 1} to ${at + x.span}` : String(at + 1))); })),
      s.span > 1 ? h('p', { class: 'quiet small' }, 'These slides share photos, so they move together.') : null,
      h('div', { class: 'st-acts' }, act('plus', 'Add', () => { if (!room(1)) return; const [pid] = unused(); insert(makeSection('single', [asPhoto(pid ?? null)], doc.ratio)); }), act('chevron-left', 'Earlier', () => moveSection(-1), { disabled: i === 0 }), act('chevron-right', 'Later', () => moveSection(1), { disabled: i === doc.sections.length - 1 }), act('copy', 'Duplicate', () => { if (!room(s.span)) return; const c = JSON.parse(JSON.stringify(s)); c.id = uid(); [...c.cells, ...c.texts].forEach(x => { x.id = uid(); }); insert(c); }), act('trash-2', 'Remove', dropSection), act('lightbulb', 'Order help', orderSheet), act('shuffle', 'Shuffle', () => { const a = slotted(); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } refill(a); }))];
  }
  function orderSheet() {
    const list = orderHelp([...new Set(usedPhotos(doc))].filter(x => bank.has(x)).map(asPhoto));
    const s = sheet('A good order', h('p', {}, 'Posts read like a short story. This is one order that works, and why.'), h('ol', { class: 'st-order' }, list.map(o => h('li', {}, h('img', { src: bank.rec(o.photo.id).url, alt: '' }), h('div', {}, h('strong', {}, o.role), h('p', { class: 'small quiet' }, o.why))))), h('p', { class: 'quiet small' }, 'Lineup cannot see what is in your photos, so check that the people and details are where you want them.'), h('div', { class: 'st-pickbar' }, h('button', { type: 'button', class: 'btn primary', onclick: () => { s.close(); const order = list.map(o => o.photo.id), rest = slotted(); order.forEach(x => { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); }); refill([...order, ...rest]); undoToast('New order in place'); } }, 'Use this order')));
  }
  function guidesPanel() { const sw1 = (k, name, sub) => h('label', { class: 'switch' }, h('span', {}, name, h('br'), h('span', { class: 'quiet small' }, sub)), h('input', { type: 'checkbox', role: 'switch', checked: shown[k], onchange: e => { shown[k] = e.target.checked; build(); } })); return [sw1('profile', 'Profile grid crop', 'What your profile page cuts off slide 1'), sw1('seams', 'Slide edges', 'Where a swipe cuts a photo'), sw1('safe', 'Story safe zone', 'Areas Instagram covers with buttons'), h('p', { class: 'quiet small' }, 'Guides are never saved into your photos.')]; }
  function trayParts() {
    const used = new Set(usedPhotos(doc)), free = doc.photos.filter(p => bank.has(p) && !used.has(p)).length;
    return [h('div', { class: 'row st-tray-head' }, h('button', { type: 'button', class: 'btn', onclick: addPhotos }, icon('image-plus'), 'Add photos'), free ? h('button', { type: 'button', class: 'btn plain', onclick: () => { const ids = unused(), left = MAX_SLIDES - slideCount(doc), ps = ids.filter(x => bank.has(x)).map(asPhoto), k = Math.min(left, Math.ceil(ps.length / 6)); if (k < Math.ceil(ps.length / 20) || k < 1) return room(MAX_SLIDES); const d = compose('mix', ps, doc.ratio, k); doc.sections.push(...d.sections); commit(); build(); toast(`${plural(ps.length, 'photo')} placed on new slides`); } }, `Place ${free} unused`) : null),
      h('div', { class: 'st-tray-grid' }, doc.photos.filter(p => bank.has(p)).map((pid, i) => h('button', { type: 'button', draggable: 'true', class: 'st-thumb' + (used.has(pid) ? ' used' : ''), 'aria-label': `Photo ${i + 1}${used.has(pid) ? ', in the post' : ', not used yet'}`, onclick: () => usePhoto(pid), ondragstart: e => { e.dataTransfer.setData('text/lineup', pid); e.dataTransfer.effectAllowed = 'copy'; } }, h('img', { src: bank.rec(pid).url, alt: '', draggable: 'false' }), used.has(pid) ? h('b', {}, icon('check')) : null))),
      h('p', { class: 'quiet small' }, desk() ? 'Drag a photo onto a space, or drop files here.' : 'Tap a photo to add it to this slide, or as a new slide.')];
  }
  function drawTray() { if (desk()) tray.replaceChildren(...trayParts().filter(Boolean)); }

  // Preview
  function previewPost() {
    const w = Math.min(340, innerWidth - 32), all = slidesOf(doc), view = h('div', { class: 'st-post' });
    const feed = () => { const dots = h('div', { class: 'st-dots', 'aria-hidden': 'true' }, all.map(() => h('i', {}))), num = h('span', { class: 'st-post-n' }, `1/${all.length}`), car = h('div', { class: 'st-car', tabindex: '0', 'aria-label': 'Swipe through the slides', style: { width: w + 'px' } }, all.map(x => mini(x.section, x.part, R(), w, bank))); const mark = () => { const i = clamp(Math.round(car.scrollLeft / w), 0, all.length - 1); [...dots.children].forEach((d, j) => d.classList.toggle('on', i === j)); num.textContent = `${i + 1}/${all.length}`; }; car.addEventListener('scroll', mark, { passive: true }); mark(); view.replaceChildren(h('div', { class: 'st-post-top' }, h('i', {}), h('strong', {}, 'you')), h('div', { class: 'st-car-wrap', style: { width: w + 'px' } }, car, all.length > 1 ? num : null), dots); };
    const profile = () => {
      const tw = (w - 4) / 3, tile = x => { const k = R().w / R().h, t = k > .75 ? tw / .75 * k : tw, m = mini(x.section, x.part, R(), t, bank); return h('div', { class: 'st-tile', style: { width: tw + 'px', height: tw / .75 + 'px' } }, m); }, blank = () => h('div', { class: 'st-tile', style: { width: tw + 'px', height: tw / .75 + 'px' } }), mine = doc.mode === 'split' ? all.slice(0, 3) : all.slice(0, 1);
      view.replaceChildren(h('div', { class: 'st-tiles', style: { width: w + 'px' } }, mine.map(tile), Array.from({ length: 9 - mine.length }, blank)), h('p', { class: 'small quiet' }, doc.mode === 'split' ? 'Three posts side by side. The grey tiles are your other posts.' : doc.ratio === '9:16' ? 'Stories do not show on the grid. This is how it looks if you post it.' : doc.ratio === '3:4' ? 'Slide 1 fills the tile with nothing cut off.' : 'Only slide 1 shows here, trimmed to 3:4.'));
    };
    const tabs = h('div'); const show = k => { tabs.replaceChildren(seg('View', [['feed', 'In the feed'], ['profile', 'On your profile']], k, show)); release(view); k === 'feed' ? feed() : profile(); }; show('feed'); const s = sheet('Preview', tabs, view, ...captionField(doc, keep)); s.closed.then(() => release(s.el));
  }

  // Keyboard, paste, drop, resize
  const nudge = (dx, dy, big) => { const f = find(); if (!f) return false; const k = big ? .05 : .01; if (sel.type === 'text') moveText(f.s, f.o, f.o.x + dx * k, f.o.y + dy * k); else { const p = bank.rec(f.o.photo); if (!p) return true; const q = photoRect(f.o, rects(f.s, sw, sh)[f.s.cells.indexOf(f.o)]), now = place(f.o, p.w, p.h, q.w, q.h); f.o.auto = false; f.o.cx = now.cx - dx * k * sw / now.dw; f.o.cy = now.cy - dy * k * sw / now.dh; const l = place(f.o, p.w, p.h, q.w, q.h); f.o.cx = l.cx; f.o.cy = l.cy; touch(f.s); } clearTimeout(nudge.t); nudge.t = setTimeout(commit, 350); return true; };
  const onKey = e => {
    if (document.querySelector('dialog[open]') || e.target.matches?.('input,textarea,select')) return; const cmd = e.metaKey || e.ctrlKey, arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; let hit = true;
    if (cmd && e.key.toLowerCase() === 'z') e.shiftKey ? step(redo, undo) : step(undo, redo); else if (cmd && e.key.toLowerCase() === 'y') step(redo, undo); else if (cmd || e.altKey) hit = false;
    else if (arrow) hit = nudge(...arrow, e.shiftKey) || (arrow[0] ? (toSlide(cur + arrow[0]), true) : false); else if (e.key === '[') toSlide(cur - 1); else if (e.key === ']') toSlide(cur + 1);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) removeSel(); else if (e.key === 'Escape' && (sel || swapFrom)) { swapFrom = null; ed.classList.remove('swapping'); select(null); }
    else if ((e.key === '+' || e.key === '=' || e.key === '-') && sel?.type === 'cell') { const f = find(); f.o.auto = false; f.o.zoom = clamp(f.o.zoom * (e.key === '-' ? 1 / 1.1 : 1.1), 1, 5); syncZoom(f.o); touch(f.s); commit(); } else hit = false;
    if (hit) e.preventDefault();
  };
  const onPaste = async e => { if (e.target.matches?.('input,textarea')) return; const files = imagesIn(e.clipboardData); if (!files.length) return; e.preventDefault(); const f = sel?.type === 'cell' && find(), ids = await bringIn(files); if (f && ids[0]) put(f.o, ids[0]); else if (ids.length) fillEmpty(ids); };
  const onOver = e => e.preventDefault(), onDrop = async e => { e.preventDefault(); const ids = await bringIn(imagesIn(e.dataTransfer)); if (ids.length) fillEmpty(ids); };
  strip.addEventListener('click', e => { if (!e.target.closest('.st-cell,.st-text') && sel) select(null); });
  let size = ''; const resized = () => { const s = strip.clientWidth + 'x' + strip.clientHeight; if (s === size || !strip.clientWidth) return; size = s; const w = sw; measure(); if (w !== sw || slides.length === 0) relayout(); else relayout(); };
  function relayout() { const row = strip.firstChild; if (!row) return; row.style.paddingInline = Math.max(0, (strip.clientWidth - sw) / 2) + 'px'; doc.sections.forEach(s => { const el = secEl(s); if (!el) return; el.style.width = s.span * sw + 'px'; el.style.height = sh + 'px'; el.querySelectorAll('.st-slide,canvas').forEach(x => { x.style.width = sw + 'px'; x.style.height = sh + 'px'; }); position(s, el); }); jump(); slides.forEach(s => { s.fresh = false; }); paintSoon(); }
  const ro = new ResizeObserver(resized), onMq = () => { document.body.classList.toggle('immersive', !desk()); if (desk() && !tool) tool = 'layout'; refresh(); }, onHide = () => { if (document.visibilityState === 'hidden') { commit(); flush(); } };

  const onLeave = () => { commit(); flush(); };
  document.body.classList.toggle('immersive', !desk());
  await Promise.all([loadType(), Promise.all([...new Set([...doc.photos, ...usedPhotos(doc)])].map(getPhoto)).then(r => bank.add(r))]);
  if (!root.isConnected) { bank.dispose(); return; }
  build(); seeFaces(); ro.observe(strip); wideMq.addEventListener('change', onMq); addEventListener('keydown', onKey); addEventListener('paste', onPaste); ed.addEventListener('dragover', onOver); ed.addEventListener('drop', onDrop); document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', onLeave);
  return async () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); wideMq.removeEventListener('change', onMq); removeEventListener('keydown', onKey); removeEventListener('paste', onPaste); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', onLeave); dropOffer(); if (snap() !== last) pending = true; release(ed); await flush(); bank.dispose(); };
}
