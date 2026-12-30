// One kind of photo: see the guide on a real example, then how to take it.
import { h, icon, iconBtn, go, pickImages, toast, isDesktop } from '../ui.js';
import { imageSize } from '../images.js';
import { styleById, photoFor } from '../data/styles.js';
import { principleById } from '../data/principles.js';
import { load, LOOK, OVERLAYS, flipFor, lastShot, rememberShot, cameraURL, back, refFor, fold, shootHome } from './common.js';

const FLASH = { avoid: ['zap-off', 'Leave flash off'], helps: ['zap', 'Flash can help'], 'close-only': ['zap', 'Flash only up close'] };
export async function render(root, { id }) {
  const s = styleById(id);
  if (!s) return go(shootHome());
  const last = lastShot(), kept = last?.id === id && s.overlays.includes(last.overlay);
  let guide = kept ? last.overlay : s.overlays[0], flip, url;
  // Every guide has its own example photo, taken the way the guide describes.
  const p = await load(photoFor(s, guide), { whole: true, eager: true, animate: true, circle: true, guide, flip: kept ? last.flip : undefined });
  flip = kept ? last.flip || 0 : flipFor(guide, p.ref.focus);

  const look = h('p', { class: 'gd-look', 'aria-live': 'polite' }), tryIt = h('a', { class: 'btn primary wide', onclick: () => rememberShot({ id, overlay: guide, flip }) }, icon('camera'), 'Try this shot');
  const turn = h('button', { type: 'button', class: 'btn plain gd-turn', onclick: () => { flip = (flip + 1) % (OVERLAYS[guide].flips || 1); set(); } }, icon('rotate-cw'), 'Turn the guide');
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide on the photo' }, [...s.overlays, null].map(o => h('button', { type: 'button', class: 'chip', dataset: { o: o || '' }, onclick: () => pickGuide(o) }, o ? OVERLAYS[o].short : 'Photo only')));
  const again = iconBtn('pencil', 'Draw the guide again', () => p.replay(), { class: 'icon-btn gd-replay' });
  p.el.append(again);
  const credit = h('p', { class: 'quiet small gd-credit' });
  const words = () => {
    for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.o === (guide || '')));
    look.textContent = !guide ? 'Look at the whole photo first. Where does your eye go?' : !url && p.ref.note || LOOK[guide];
    credit.textContent = p.ref.author ? `Photo: ${p.ref.author}` : ''; credit.hidden = !!url || !p.ref.author;
    again.hidden = !guide; turn.hidden = !(OVERLAYS[guide]?.flips > 1);
    tryIt.href = cameraURL(id, { overlay: guide, flip });
  };
  const set = () => { p.show(guide, flip); words(); };
  let turnTo = 0;
  async function pickGuide(o) {
    const mine = ++turnTo; guide = o;
    if (o && !url) { const id = photoFor(s, o); if (id !== p.ref.id) { const next = { ...(await refFor(id)), id }; if (mine !== turnTo || url) return; flip = flipFor(o, next.focus); p.use(next, o, flip); return words(); } }
    flip = o ? flipFor(o, p.ref.focus) : 0; set();
  }
  const example = async () => { const id = photoFor(s, guide || s.overlays[0]); return { ...(await refFor(id)), id }; };
  words();

  const own = h('button', { type: 'button', class: 'btn plain gd-own', onclick: async () => {
    if (url) { URL.revokeObjectURL(url); url = null; const back = await example(); flip = guide ? flipFor(guide, back.focus) : 0; p.use(back, guide, flip); own.lastChild.textContent = 'See the guides on my own photo'; words(); return; }
    const [f] = await pickImages({ multiple: false }); if (!f) return;
    try {
      const { w, h: hh } = await imageSize(f); url = URL.createObjectURL(f);
      p.use({ src: url, w, h: hh, focus: [.5, .5], alt: 'Your own photo', id: s.ref }); own.lastChild.textContent = 'Go back to the example photos'; words();
    } catch { toast('That photo could not be opened. Try a different one.'); }
  } }, icon('image-plus'), h('span', {}, 'See the guides on my own photo'));

  const [fi, ft] = FLASH[s.flash] || FLASH.avoid;
  root.append(h('div', { class: 'page gd-shot' },
    h('header', { class: 'page-head' }, back(isDesktop() ? '#/shoot' : '#/camera/' + id, isDesktop() ? 'Back to all shots' : 'Back to the camera'), h('h1', {}, s.name)),
    h('div', { class: 'gd-cols' },
      h('div', { class: 'gd-stage' },
        h('div', { class: 'gd-hero' }, p.el),
        chips, look),
      h('div', { class: 'gd-body' },
        fold('How to take it', h('ol', { class: 'gd-steps' }, s.steps.map(t => h('li', {}, t)))),
        fold('Why it works', h('p', {}, s.why)),
        fold('Easy mistakes', h('ul', { class: 'gd-list' }, s.mistakes.map(t => h('li', {}, t)))),
        fold('Light and flash', h('p', { class: 'gd-flash' }, icon(fi), h('span', {}, h('strong', {}, ft + '. '), s.flashTip))),
        fold('Try the guide on your own photo', h('div', { class: 'row gd-tools' }, own, turn), credit),
        fold('Ideas behind this shot', h('ul', { class: 'gd-links' }, s.principles.map(principleById).filter(Boolean).map(x => h('li', {}, h('a', { href: '#/learn/' + x.id }, h('span', {}, h('strong', {}, x.name), h('span', { class: 'quiet small' }, x.line)), icon('chevron-right')))))))),
    h('div', { class: 'gd-dock' }, tryIt)));
  return () => { p.stop(); if (url) URL.revokeObjectURL(url); };
}
