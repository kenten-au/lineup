// Pieces shared by the guide screens.
import { h, icon, sheet, isDesktop } from '../ui.js';
import { targets, bestFlip, OVERLAYS } from '../overlays.js';
import { refs } from '../data/refs.js';
import { pencil } from './pencil.js';
import { scene } from './scenes.js';

/** What to look at when a guide is on the photo. */
export const LOOK = {
  thirds: 'Look where the lines cross. The main thing goes on a line or near a crossing.',
  phi: 'Look near the inner crossings. They sit a little closer to the middle than thirds.',
  spiral: 'Follow the curve in. Your subject goes where it curls up tight.',
  triangle: 'Look along the long slanted line, then at the points where the short lines meet it.',
  plate: 'Look at the big circle. The plate or the dish fills it, so the food is large in the picture.',
  glass: 'Look at the outline of the glass. The rim is near the top, the foot near the bottom, and it stands straight.',
  plates: 'Look at the circles. Each plate fills one, seen from straight above.',
  dining: 'Look at the heads above the curve. The faces go at the top, and the edge of the table goes at the bottom.',
  hands: 'Look at the circle above the bowl. The hands and what they are doing go there.',
  face: 'Look at the big oval. Your face fills it, with your eyes on the short line.',
  bust: 'Look at the head and shoulders. The eyes go on the line, with a small gap above the hair.',
  beside: 'Look at the person on one side. The view gets the rest of the picture.',
  horizon: 'Look at the long line. The water or the ground ends there, and the hills or the sky go above it.',
  passers: 'Look at the two people. They are seen from head to toe, with some street around them.',
  loupe: 'Look at the magnifying glass. One small thing fills it, and everything around it stays plain.',
  item: 'Look at the box. The whole item fits inside it, standing on the table line.',
  ears: 'Look at the ears and the eye line. Hold the phone as low as the pet, so its eyes land on the line.',
  centre: 'Look at the circle. The subject sits inside it, with even space around.',
  symmetry: 'Compare the two sides of the middle line. They should nearly match.',
  portrait: 'Look at the eyes. They go near the second line down, with a small gap above the head.',
  fullbody: 'Look at the top and bottom lines. Head and shoes both stay between them.',
  group: 'Look at the box. Every face stays inside it, away from the edges.',
  layers: 'Look at the three bands: something near, something in the middle, something far.',
  leading: 'Follow the lines from the bottom corners. They point at where the eye should end up.',
  frame: 'Look at the shape around the edge. Something near you surrounds the subject.',
};
export async function refFor(id) {
  const r = (await refs())[id];
  if (!r?.src || !(r.w > 0 && r.h > 0)) return scene(id);
  // Paths in refs.json may be bare names or start with assets/ref/.
  return { focus: [.5, .5], alt: '', ...r, src: r.src.includes('/') ? r.src : 'assets/ref/' + r.src };
}
/** The turn (0-3) that fits a guide to where the subject is. */
export function flipFor(guide, focus) {
  if (guide === 'spiral') return bestFlip(focus);
  if (guide === 'beside') return focus[0] < .5 ? 1 : 0;
  if (guide !== 'triangle') return 0;
  const near = f => Math.min(...targets('triangle', f).map(([x, y]) => Math.hypot(x - focus[0], y - focus[1])));
  return near(1) < near(0) ? 1 : 0;
}
/**
 * A photo on the table with a guide drawn on it.
 * whole: keep the photo's own shape. Otherwise it is cropped to its box around the subject, and the guide is cropped with it.
 */
export function print(ref, { guide = null, flip, whole = false, animate = false, eager = false, cls = '', circle = false } = {}) {
  const canvas = h('canvas', { class: 'gd-pencil', 'aria-hidden': 'true' });
  const img = h('img', { alt: ref.alt || '', loading: eager ? 'eager' : 'lazy', decoding: 'async', draggable: 'false' });
  const el = h('div', { class: `print gd-print ${cls}` }, img, canvas);
  let stop = () => {}, last = '', state = { guide, flip }, play = animate;
  const setShape = () => { if (whole) { el.style.aspectRatio = `${ref.w} / ${ref.h}`; el.style.setProperty('--ratio', ref.w / ref.h); } };
  function draw() {
    const w = el.clientWidth, H = el.clientHeight; if (!w || !H) return;
    const [fx, fy] = ref.focus, r = ref.w / ref.h, dw = Math.max(w, H * r), dh = dw / r;
    const ox = Math.min(0, Math.max(w - dw, w / 2 - fx * dw)), oy = Math.min(0, Math.max(H - dh, H / 2 - fy * dh));
    img.style.objectPosition = `${dw - w > .5 ? ox / (w - dw) * 100 : 50}% ${dh - H > .5 ? oy / (H - dh) * 100 : 50}%`;
    const key = [w, H, state.guide, state.flip, ref.src.slice(0, 80)].join(); if (key === last && !play) return; last = key;
    stop();
    const f = state.flip ?? (state.guide ? flipFor(state.guide, ref.focus) : 0);
    const near = circle && state.guide && ['thirds', 'phi', 'spiral', 'triangle', 'portrait'].includes(state.guide) && targets(state.guide, f).some(([x, y]) => Math.hypot(x - fx, y - fy) < .13);
    stop = pencil(canvas, state.guide, { w, h: H, ratio: r, flip: f, map: (x, y) => [ox + x * dw, oy + y * dh], focus: near ? ref.focus : null, animate: play });
    play = false;
  }
  img.addEventListener('error', () => { if (!ref.drawn) { ref = { ...scene(ref.id || 'landscape') }; setShape(); img.src = ref.src; last = ''; draw(); } });
  setShape(); img.src = ref.src;
  const ro = new ResizeObserver(draw); ro.observe(el);
  return {
    el, get ref() { return ref; },
    show(g, f) { state = { guide: g, flip: f }; play = !!g; draw(); },
    replay() { play = true; draw(); },
    /** Another photo, and with it another guide. The guide is drawn once the photo is there. */
    use(next, g = state.guide, f) { ref = next; state = { guide: g, flip: f }; img.alt = ref.alt || ''; stop(); canvas.width = canvas.width; setShape(); img.src = ref.src; last = ''; play = !!g; const go = () => { if (ref === next) draw(); }; img.decode ? img.decode().then(go, go) : go(); },
    stop() { stop(); ro.disconnect(); },
  };
}
export const load = async (id, opts) => print({ ...(await refFor(id)), id }, opts);

const LAST = 'lineup.last', LEARNED = 'lineup.learned';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
export const lastShot = () => read(LAST, null);
export const rememberShot = v => write(LAST, { ...v, at: Date.now() });
/** The kind of photo someone was taking a moment ago. After a few hours the camera starts fresh. */
export const recentKind = () => { const l = lastShot(); return l?.at && Date.now() - l.at < 3 * 36e5 ? l.id : null; };
/** Where taking photos starts: the camera itself on a phone, the shot list on a computer. */
export const shootHome = () => isDesktop() ? '#/shoot' : '#/camera';
export const learned = () => { const v = read(LEARNED, []); return new Set(Array.isArray(v) ? v : []); };
export const setLearned = (id, on) => { const s = learned(); on ? s.add(id) : s.delete(id); write(LEARNED, [...s]); };
export const forget = () => { for (const k of [LAST, LEARNED]) try { localStorage.removeItem(k); } catch { /* ignore */ } };
export const cameraURL = (id, { overlay, flip } = {}) => {
  const q = new URLSearchParams();
  if (overlay) q.set('overlay', overlay);
  if (flip) q.set('flip', flip);
  const s = q.toString(); return `#/camera/${id}${s ? '?' + s : ''}`;
};
export const back = (href, label) => h('a', { class: 'icon-btn gd-back', href, 'aria-label': label, title: label }, icon('chevron-left'));
/** Details that stay out of the way until someone wants them. */
export const fold = (title, ...kids) => h('details', { class: 'gd-fold' }, h('summary', {}, h('span', {}, title), icon('chevron-down')), h('div', { class: 'stack tight' }, ...kids));
/** Radio buttons that look like one control. */
export function segment(label, name, options, value, onpick) {
  return h('fieldset', { class: 'gd-seg' }, h('legend', { class: 'vh' }, label), options.map(([v, text]) =>
    h('label', {}, h('input', { type: 'radio', name, value: String(v), checked: v === value, onchange: () => onpick(v) }), h('span', {}, text))));
}
export { OVERLAYS };
export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent);
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const homeScreenSteps = () => [h('p', {}, 'It opens full screen, so there is more room for the camera.'),
  h('ol', { class: 'gd-steps' }, ['Tap the Share button in Safari. You may need to tap the three dots first.', 'Choose Add to Home Screen.', 'Open Lineup from its new icon.'].map(t => h('li', {}, t))),
  h('p', { class: 'quiet small' }, 'The Home Screen version keeps its own photos, so save the ones you want from here first. iPhone may ask for the camera each time you open it.')];
export const homeScreenSheet = () => sheet('Keep Lineup on your Home Screen', ...homeScreenSteps());
export const bytes = n => n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`;
