// #/photo/:id: one print, large, with what to do next. ?fresh=1 leads with the feedback.
import { h, icon, iconBtn, toast, sheet, go, pickImages, isDesktop } from '../ui.js';
import { getPhoto, listPhotos, updatePhoto, setEdited, current, takenTime } from '../store.js';
import { saveFiles } from '../images.js';
import { overlaySVG, OVERLAYS } from '../overlays.js';
import { settings } from '../settings.js';
import { styleById } from '../data/styles.js';
import { cameraURL, lastShot } from '../guide/common.js';
import { fileFor, deleteWithUndo, needsSaving, markSaved, openError, explain } from './shared.js';
import { critique } from './critique.js';
import { openCrop, cropPreview, renderCrop } from './crop.js';
let guide = null, flip = 0; // stays the same while moving between photos

export async function render(root, { id, query }) {
  let ids = (await listPhotos()).map(p => p.id), p = null, fresh = query.get('fresh') === '1', closeOne = null, dead = false, token = 0;
  const page = h('div', { class: 'page ph-one' }); root.append(page);

  async function open(next) {
    const mine = ++token, rec = await getPhoto(next); if (dead || mine !== token) return;
    closeOne?.(); closeOne = null; p = rec;
    if (!p) return page.replaceChildren(h('div', { class: 'empty' }, h('h1', {}, 'This photo isn\'t here'), h('p', {}, 'It may have been deleted, or the browser cleared its storage.'), h('a', { class: 'btn primary', href: '#/photos' }, 'All photos')));
    closeOne = draw();
  }
  function step(d) {
    const to = ids[ids.indexOf(p.id) + d]; if (!to) return false;
    fresh = false; history.replaceState(null, '', '#/photo/' + to); open(to); return true;
  }

  function draw() {
    const style = styleById(p.styleId), show = current(p), url = URL.createObjectURL(show.blob), extra = [], mine = token;
    const urlFor = b => { const u = URL.createObjectURL(b); extra.push(u); return u; };
    const file = fileFor(p); // ready before the tap, so the share menu opens at once
    const me = p.id, at = ids.indexOf(me), when = new Date(takenTime(p));
    // A slow change to this photo must never replace p once another photo is open.
    const mineStill = () => mine === token && !dead, take = rec => { if (rec && mineStill()) p = rec; };
    const img = h('img', { src: url, alt: `${style ? style.name + ' photo' : 'Photo'} from ${when.toLocaleDateString([], { day: 'numeric', month: 'long' })}`, decoding: 'async', draggable: 'false' });
    const inner = h('div', { class: 'ph-inner' }, img), print = h('div', { class: 'print ph-print', style: { '--r': show.w / show.h } }, inner);
    const holdTag = h('span', { class: 'ph-tag', hidden: true }, 'Original'), zoomBtn = iconBtn('search', 'Check focus at actual size', () => zoom.toggle(), { 'aria-pressed': 'false' });
    const stage = h('div', { class: 'ph-stage' }, print, holdTag, zoomBtn,
      at > 0 ? iconBtn('chevron-left', 'Newer photo', () => step(-1), { class: 'icon-btn ph-prev' }) : null, at >= 0 && at < ids.length - 1 ? iconBtn('chevron-right', 'Older photo', () => step(1), { class: 'icon-btn ph-next' }) : null);
    zoomBtn.classList.add('ph-zoom');
    const zoom = zoomer(stage, print, inner, show, { onZoom: z => { zoomBtn.setAttribute('aria-pressed', String(z)); stage.classList.toggle('zoomed', z); }, onSwipe: step });

    const fav = iconBtn('heart', 'Favourite', async () => { const on = fav.getAttribute('aria-pressed') !== 'true'; fav.setAttribute('aria-pressed', String(on)); try { take(await updatePhoto(me, { favorite: on })); } catch (e) { fav.setAttribute('aria-pressed', String(!on)); toast(explain(e)); } }, { 'aria-pressed': String(!!p.favorite) });
    const save = h('button', { type: 'button', class: 'btn' + (fresh ? '' : ' primary'), onclick: async () => {
      try { const r = await saveFiles([file]); if (r === 'cancelled') return; await markSaved([me]); take(await getPhoto(me)); if (mineStill()) note.textContent = savedText(); toast(r === 'shared' ? 'Photo handed over' : 'Photo downloaded'); } catch (e) { toast(explain(e)); }
    } }, icon('download'), isDesktop() ? 'Download' : 'Save to phone');
    const savedText = () => p.savedAt ? `Saved or shared ${new Date(p.savedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : needsSaving(p) ? `Not saved to your ${isDesktop() ? 'computer' : 'phone'} yet` : '';
    const note = h('p', { class: 'small quiet' }, savedText());
    const del = async () => { try { const gone = p.id, back = fresh; if (await deleteWithUndo([p], () => go('#/photo/' + gone))) go(back && p.styleId ? '#/shot/' + p.styleId : '#/photos'); } catch (e) { toast(explain(e)); } };

    const top = h('header', { class: 'ph-top' }, h('a', { class: 'icon-btn', href: '#/photos', 'aria-label': 'All photos', title: 'All photos' }, icon('arrow-left')),
      h('h1', {}, style?.name || 'Photo', h('span', { class: 'quiet' }, when.toLocaleDateString([], { day: 'numeric', month: 'short' }))), fav, iconBtn('info', 'Details', details), fresh ? null : iconBtn('trash-2', 'Delete photo', del));
    const talk = h('section', { class: 'ph-talk', 'aria-label': 'Feedback', 'aria-live': 'polite' });
    const freshRow = h('div', { class: 'ph-fresh' },
      h('a', { class: 'btn', href: cameraURL(p.styleId || 'portrait', lastShot()?.id === p.styleId ? lastShot() : {}) }, icon('rotate-ccw'), 'Try again'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => { fresh = false; history.replaceState(null, '', '#/photo/' + p.id); toast('Kept in Photos'); open(p.id); } }, icon('check'), 'Keep it'), iconBtn('trash-2', 'Delete photo', del));
    const actions = h('div', { class: 'stack tight' }, h('div', { class: 'ph-actions' }, save, h('a', { class: 'btn', href: '#/create/new?photos=' + p.id }, icon('layout-grid'), 'Make a post')), note);
    page.replaceChildren(h('div', { class: 'ph-cols' + (fresh ? ' is-fresh' : '') }, top, h('div', { class: 'ph-left' }, stage, guides(inner, show, style)), h('div', { class: 'ph-right' }, fresh ? [talk, freshRow, actions] : [actions, talk], editing())));

    /* Feedback */
    async function getFeedback() {
      talk.replaceChildren(h('div', { class: 'row ph-wait' }, h('span', { class: 'busy' }), h('span', {}, 'Looking at your photo')));
      const target = p;
      try { const c = await critique(current(target).blob, target.styleId); c.of = target.edited ? 'edited' : 'original'; let rec = null; try { rec = await updatePhoto(target.id, { critique: c }); } catch (e) { console.warn('Feedback not stored', e); } if (!mineStill()) return; p = rec || { ...p, critique: c }; drawTalk(); }
      catch (e) { console.warn(e); if (mine === token && !dead) talk.replaceChildren(h('p', {}, 'Lineup couldn\'t read this photo well enough to say anything useful.'), again('Try once more')); }
    }
    const again = text => h('button', { type: 'button', class: 'ph-link', onclick: getFeedback }, text);
    function drawTalk() {
      const c = p.critique;
      if (!c) return talk.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: getFeedback }, icon('lightbulb'), 'Get feedback'));
      const items = (list, ic, label) => list.map(t => h('li', {}, icon(ic), h('span', {}, h('span', { class: 'vh' }, label), t)));
      const cropBox = h('div');
      talk.replaceChildren(h('h2', {}, c.headline), h('ul', { class: 'ph-points' }, items(c.good, 'check', 'What worked: '), items(c.next, 'lightbulb', 'Next time: ')),
        ...(c.note ? [h('p', { class: 'small quiet' }, c.note)] : []), ...(p.edited && c.of !== 'edited' ? [h('p', { class: 'small quiet' }, 'This is about the original. Look again to get feedback on the edited version.')] : []), cropBox, again('Look again'));
      if (c.crop && c.of === 'original' && !p.edited) offer(c.crop, cropBox);
    }
    async function offer(crop, box) {
      try {
        const view = await cropPreview(p.blob, crop, 480); if (mine !== token || dead) return;
        view.setAttribute('role', 'img'); view.setAttribute('aria-label', 'Preview of the suggested crop');
        const use = h('button', { type: 'button', class: 'btn', onclick: async () => { use.disabled = true; try { const out = await renderCrop(p.blob, crop); if (out && mineStill()) await applyCrop({ ...out, recipe: crop }); } catch (e) { toast(explain(e)); } use.disabled = false; } }, 'Use this crop');
        box.replaceChildren(h('div', { class: 'ph-offer' }, view, h('div', { class: 'stack tight' }, h('p', {}, h('strong', {}, 'A crop to try. '), crop.reason), h('div', { class: 'row' }, use, h('button', { type: 'button', class: 'btn plain', onclick: () => cropTool(crop) }, 'Adjust')))));
      } catch (e) { console.warn(e); }
    }
    let later = 0;
    if (p.critique) drawTalk(); else if (settings().coachAfter) { talk.replaceChildren(h('div', { class: 'row ph-wait' }, h('span', { class: 'busy' }), h('span', {}, 'Looking at your photo'))); later = setTimeout(getFeedback, fresh ? 60 : 600); } else drawTalk();

    /* Editing */
    async function applyCrop(out) {
      const was = p.edited, more = { recipe: out.recipe, wasSaved: was && 'wasSaved' in was ? was.wasSaved : p.savedAt }; if (base()) more.source = base();
      await setEdited(me, out.blob, more, { savedAt: null, ...staleTalk() });
      toast(out.reduced ? 'Cropped, at 16 megapixels to fit this device\'s memory' : 'Cropped. The original is kept.'); if (mineStill()) { await open(me); scrollTo(0, 0); }
    }
    // An edited version from another app is what gets cropped, so that work isn't thrown away.
    const base = () => p.edited ? p.edited.source || (p.edited.recipe ? null : p.edited.blob) : null;
    // Feedback about a version that is gone would only confuse.
    const staleTalk = () => p.critique?.of === 'edited' ? { critique: null } : {};
    async function cropTool(start) {
      try { const from = base(), out = await openCrop(from || p.blob, start || p.edited?.recipe); if (!out || !mineStill()) return;
        if (out.unchanged) { if (!p.edited?.recipe) return; if (!from) return await revert(); await setEdited(me, from, {}, { savedAt: p.edited.wasSaved ?? null, ...staleTalk() }); if (mineStill()) await open(me); return; } await applyCrop(out); } catch (e) { toast(explain(e)); }
    }
    async function revert() {
      const { edited: was, savedAt, critique: said = null } = p, gone = me;
      try { await updatePhoto(gone, { edited: null, ...('wasSaved' in was ? { savedAt: was.wasSaved } : {}), ...staleTalk() }); } catch (e) { return toast(explain(e)); }
      toast('Back to the original', { action: 'Undo', onAction: async () => { try { await updatePhoto(gone, { edited: was, savedAt, critique: said }); if (!dead && p?.id === gone) open(gone); } catch (e) { toast(explain(e)); } } }); if (mineStill()) open(gone);
    }
    async function replace() {
      const [f] = await pickImages({ multiple: false }); if (!f) return;
      try { await setEdited(me, f, {}, staleTalk()); toast('Edited version added. Your posts will use it.'); if (mineStill()) { await open(me); scrollTo(0, 0); } } catch (e) { toast(await openError(f, e), { ms: 8000 }); }
    }
    function editing() {
      const compare = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'false' }, icon('eye'), 'Hold to see the original');
      if (p.edited) {
        const before = urlFor(p.blob); let warm = new Image(); warm.src = before;
        const swap = on => { compare.setAttribute('aria-pressed', String(on)); holdTag.hidden = !on; img.src = on ? before : url; print.classList.toggle('before', on); };
        compare.addEventListener('pointerdown', e => { compare.setPointerCapture(e.pointerId); swap(true); });
        for (const t of ['pointerup', 'pointercancel', 'blur']) compare.addEventListener(t, () => swap(false));
        compare.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) swap(true); } }); compare.addEventListener('keyup', () => swap(false));
        compare.addEventListener('contextmenu', e => e.preventDefault());
      }
      return h('section', { class: 'ph-edit' }, h('h2', {}, 'Edit'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => cropTool() }, icon('crop'), 'Crop and straighten'), p.edited ? compare : null),
        h('p', {}, 'Save it, edit it in Photos or any app, then bring the edited version back.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: replace }, icon('replace'), 'Replace with edited version'), p.edited ? h('button', { type: 'button', class: 'btn plain', onclick: revert }, icon('undo-2'), 'Go back to the original') : null));
    }
    function details() {
      const px = r => `${r.w} × ${r.h} (${(r.w * r.h / 1e6).toFixed(1)} megapixels)`, mb = b => b.size > 1e6 ? `${(b.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b.size / 1e3))} KB`;
      const rows = [['Date', when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })], ...(p.source === 'import' ? [['Imported', new Date(p.createdAt).toLocaleDateString([], { dateStyle: 'medium' })]] : []), ['Style', style?.name || 'None'], ['Size', px(p)], ['File', `${(p.blob.type || 'image').replace('image/', '').toUpperCase()}, ${mb(p.blob)}`],
        ...(p.edited ? [['Edited version', `${px(p.edited)}, ${mb(p.edited.blob)}`]] : []), ['On your phone', p.savedAt ? 'Saved or shared ' + new Date(p.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : p.source === 'import' ? 'Imported from this device' : 'Not saved yet']];
      sheet('Details', h('dl', { class: 'ph-details' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
    }
    return () => { clearTimeout(later); zoom.stop(); URL.revokeObjectURL(url); extra.forEach(u => URL.revokeObjectURL(u)); };
  }

  function guides(inner, show, style) {
    const box = h('div', { class: 'ph-guides' }), order = [...new Set([...(style?.overlays || []), ...Object.keys(OVERLAYS)])];
    const paint = () => {
      inner.querySelector('.guide-svg')?.remove();
      if (guide) inner.append(overlaySVG(guide, { ratio: show.w / show.h, flip }));
      const n = OVERLAYS[guide]?.flips || 0, left = box.querySelector('.chips')?.scrollLeft || 0;
      const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide on top of the photo' }, h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!guide), onclick: () => set(null) }, 'No guide'),
        order.map(id => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(guide === id), onclick: () => set(id) }, OVERLAYS[id].short)));
      box.replaceChildren(chips, ...(n ? [iconBtn('flip-horizontal', 'Flip the guide', () => { flip = (flip + 1) % n; paint(); })] : [])); chips.scrollLeft = left;
    };
    const set = id => { guide = id; flip = 0; const f = box.contains(document.activeElement); paint(); if (f) box.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); };
    paint(); return box;
  }

  const keys = e => {
    if (!p || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea,select,.chips') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft' && step(-1) || e.key === 'ArrowRight' && step(1)) e.preventDefault();
  };
  addEventListener('keydown', keys);
  await open(id);
  return () => { dead = true; removeEventListener('keydown', keys); closeOne?.(); };
}

/** Pinch, double-tap or tap to see actual pixels, drag to look around, swipe sideways when not zoomed. */
function zoomer(stage, print, inner, size, { onZoom, onSwipe }) {
  let k = 1, x = 0, y = 0, base = null, drag = null; const pts = new Map();
  const real = () => Math.max(2, size.w / print.clientWidth / (devicePixelRatio || 1)), most = () => real() * 2;
  const apply = () => { const w = print.clientWidth, hh = print.clientHeight; x = Math.min(0, Math.max(w - w * k, x)); y = Math.min(0, Math.max(hh - hh * k, y)); inner.style.transform = k === 1 ? '' : `translate(${x}px,${y}px) scale(${k})`; onZoom(k > 1); };
  const to = (nk, cx, cy) => { nk = Math.min(most(), Math.max(1, nk)); x = cx - (cx - x) * nk / k; y = cy - (cy - y) * nk / k; k = nk; if (k < 1.02) { k = 1; x = y = 0; } apply(); };
  const local = e => { const r = print.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const toggle = (cx = print.clientWidth / 2, cy = print.clientHeight / 2) => { inner.classList.add('ease'); to(k > 1 ? 1 : real(), cx, cy); setTimeout(() => inner.classList.remove('ease'), 260); };
  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
  const down = e => { if (e.button) return; print.setPointerCapture(e.pointerId); pts.set(e.pointerId, local(e)); if (pts.size === 2) { base = { ...two(), k }; drag = null; } else if (pts.size === 1) drag = { s: local(e), l: local(e), moved: false, t: performance.now() }; };
  const move = e => {
    if (!pts.has(e.pointerId)) return; const now = local(e); pts.set(e.pointerId, now);
    if (pts.size === 2 && base) { const t = two(); x += t.c[0] - base.c[0]; y += t.c[1] - base.c[1]; base.c = t.c; to(base.k * t.d / base.d, ...t.c); }
    else if (drag) { if (Math.hypot(now[0] - drag.s[0], now[1] - drag.s[1]) > 8) drag.moved = true; if (k > 1) { x += now[0] - drag.l[0]; y += now[1] - drag.l[1]; apply(); } else if (drag.moved) inner.style.transform = `translateX(${(now[0] - drag.s[0]) * .5}px)`; drag.l = now; }
  };
  const up = e => {
    if (!pts.delete(e.pointerId)) return; const d = drag;
    if (base) { if (!pts.size) base = null; return; }
    drag = null; if (!d) return;
    const dx = d.l[0] - d.s[0], dy = d.l[1] - d.s[1];
    if (e.type === 'pointercancel') { if (k === 1) inner.style.transform = ''; return; }
    if (!d.moved) { if (performance.now() - d.t < 400) toggle(...d.s); return; }
    if (k === 1) { if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && onSwipe(dx < 0 ? 1 : -1)) return; inner.style.transform = ''; }
  };
  const wheel = e => { if (!e.ctrlKey) return; e.preventDefault(); to(k * Math.exp(-e.deltaY / 120), ...local(e)); };
  print.addEventListener('pointerdown', down); print.addEventListener('pointermove', move); print.addEventListener('pointerup', up); print.addEventListener('pointercancel', up); print.addEventListener('wheel', wheel, { passive: false });
  const ro = new ResizeObserver(() => apply()); ro.observe(print);
  return { toggle: () => toggle(), stop: () => ro.disconnect() };
}
