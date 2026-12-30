// Light and color settings: what each control does, the ready-made looks, and how they adapt to a photo. No page elements, so tests can check it.
//
// An edit is { look, strength, delta, subject, also, reach, sun }. `also` holds more subjects, for photos of several people. Positions are fractions of the picture as cropped.
// The value of a control is the look's value times the strength, plus what the person changed by hand (delta).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const C = (id, tab, name, min, text) => ({ id, tab, name, min, max: 100, text });
export const TABS = [['looks', 'Looks'], ['light', 'Light'], ['subject', 'Subject'], ['color', 'Color'], ['finish', 'Finish']];
export const CONTROLS = [
  C('exposure', 'light', 'Brightness', -100, 'Makes the whole photo lighter or darker.'),
  C('shape', 'light', 'Light and dark', 0, 'Bright areas get brighter and dark areas darker. Photographers call this dodge and burn.'),
  C('highlights', 'light', 'Bright areas', -100, 'Left calms a bright sky or window. Right makes it glow.'),
  C('shadows', 'light', 'Dark areas', -100, 'Right shows more in the shadows. Left hides them.'),
  C('contrast', 'light', 'Contrast', -100, 'How far apart the lights and darks are.'),
  C('floor', 'light', 'Keep dark detail', 0, 'Stops the darkest parts turning into solid black, like film.'),
  C('light', 'subject', 'Light on subject', 0, 'Lifts only the subject, so the eye goes there first.'),
  C('around', 'subject', 'Darken around', 0, 'Quiets everything except the subject.'),
  C('beam', 'subject', 'Light beam', 0, 'A shaft of light toward the subject. Drag the sun to choose where it comes from.'),
  C('blur', 'subject', 'Soften background', 0, 'Makes the background less sharp, like a big camera lens.'),
  C('pop', 'subject', 'Sharpen subject', 0, 'Brings out fine detail on the subject only.'),
  C('warmth', 'color', 'Warmth', -100, 'Left is cool and blue. Right is warm and golden.'),
  C('tint', 'color', 'Tint', -100, 'Fixes a green or pink cast. Left is greener, right is pinker.'),
  C('vibrance', 'color', 'Quiet colors', -100, 'Lifts the dull colors and leaves skin alone.'),
  C('saturation', 'color', 'All colors', -100, 'Every color stronger or weaker.'),
  C('tone', 'color', 'Color mood', 0, 'Puts one color in the shadows and another in the light. Pick the pair above.'),
  C('clarity', 'finish', 'Texture', -100, 'Right brings out texture. Left smooths it, which suits skin.'),
  C('sharpen', 'finish', 'Sharpness', 0, 'Crisper edges everywhere. A little is enough.'),
  C('vignette', 'finish', 'Dark edges', 0, 'Darkens the corners so the middle holds the eye.'),
  C('grain', 'finish', 'Film grain', 0, 'Fine texture like old film.'),
];
export const controlById = id => CONTROLS.find(c => c.id === id);

/** Two hues, one for the shadows and one for the light, with the color theory behind the pair. */
export const PAIRS = [
  { id: 'teal', name: 'Teal and orange', dark: 195, bright: 34, why: 'Opposite colors make each other stronger. Skin is orange, so teal shadows make people stand out.' },
  { id: 'gold', name: 'Blue and gold', dark: 222, bright: 44, why: 'Opposites again, but calmer. It is what the sky and the sun do just after sunset.' },
  { id: 'warm', name: 'All warm', dark: 14, bright: 42, why: 'Neighboring colors feel calm and close. Good for sunsets, food and family.' },
  { id: 'cool', name: 'All cool', dark: 228, bright: 188, why: 'Neighboring blues feel quiet and distant. Good for rain, snow and night.' },
  { id: 'rose', name: 'Green and rose', dark: 158, bright: 345, why: 'Opposites with a soft, old-film feel. Good with plants and skin.' },
];
export const pairById = id => PAIRS.find(p => p.id === id) || PAIRS[0];

/** Looks give full-strength values. `why` says what to notice, so using a look also teaches it. */
export const LOOKS = [
  { id: 'none', name: 'Original', why: 'Your photo as it was taken.', set: {} },
  { id: 'clean', name: 'Clean', why: 'Balances the light and brings back quiet colors. A good start for any photo.', set: { vibrance: 16, clarity: 8, sharpen: 10 } },
  { id: 'beam', name: 'Light beam', why: 'The light and your subject get brighter and the rest falls back, but the darkest parts keep some detail.', pair: 'gold',
    set: { shape: 54, around: 52, light: 40, beam: 76, highlights: -14, floor: 26, tone: 26, warmth: 8, clarity: 12, vignette: 18, blur: 8, pop: 20 } },
  { id: 'cinema', name: 'Cinema', why: 'Teal shadows against warm light. Opposite colors push the subject forward.', pair: 'teal',
    set: { contrast: 16, shape: 18, around: 24, light: 18, tone: 52, saturation: -10, floor: 30, blur: 18, vignette: 14, pop: 14 } },
  { id: 'moody', name: 'Moody', why: 'Dark and calm, with one brighter place to look. The colors step back so the light does the work.', pair: 'gold',
    set: { exposure: -16, shape: 30, around: 42, light: 34, saturation: -24, tone: 24, floor: 34, clarity: 14, vignette: 26, contrast: 8, pop: 14 } },
  { id: 'golden', name: 'Golden hour', why: 'Warm light and warm shadows, like the last hour of sun. Neighboring colors feel calm.', pair: 'warm',
    set: { warmth: 34, tint: 4, highlights: -22, shadows: 14, tone: 34, vibrance: 10, light: 18, around: 12, beam: 22, clarity: -6 } },
  { id: 'soft', name: 'Soft portrait', why: 'Gentle contrast and a softer background, so the face is the sharpest and brightest thing.', pair: 'warm',
    set: { contrast: -8, highlights: -18, shadows: 20, clarity: -26, warmth: 8, tone: 12, light: 24, around: 14, blur: 44, floor: 12, pop: 16 } },
  { id: 'airy', name: 'Bright and airy', why: 'Open shadows and light colors. Suits white rooms, food and summer.', pair: 'gold',
    set: { exposure: 24, shadows: 34, highlights: -16, contrast: -10, saturation: -6, vibrance: 12, floor: 16, light: 8 } },
  { id: 'mono', name: 'Black and white', why: 'Without color, only light and shape are left. Look for strong light first.',
    set: { mono: 100, contrast: 24, shape: 28, around: 22, light: 22, clarity: 20, grain: 20, pop: 18, vignette: 14 } },
];
export const lookById = id => LOOKS.find(l => l.id === id) || LOOKS[0];
export const KEYS = [...CONTROLS.map(c => c.id), 'mono'];
export const NEW_EDIT = { look: 'none', strength: 100, delta: {}, pair: null, subject: null, also: [], reach: .26, sun: null };

const toLinear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
/** Pixels → what the looks need to know. a.mid, a.low, a.high are brightness 0-1; glow is where the light is. */
export function analyse(data, w, h) {
  const hist = new Uint32Array(256), n = w * h, cells = 8, sum = new Float64Array(cells * cells), count = new Uint32Array(cells * cells);
  for (let i = 0; i < n; i++) {
    const v = data[i * 4] * .2126 + data[i * 4 + 1] * .7152 + data[i * 4 + 2] * .0722; hist[Math.min(255, Math.round(v))]++;
    const c = Math.min(cells - 1, (i % w) * cells / w | 0) + Math.min(cells - 1, (i / w | 0) * cells / h | 0) * cells; sum[c] += v; count[c]++;
  }
  const at = q => { let t = 0; for (let v = 0; v < 256; v++) { t += hist[v]; if (t >= q * n) return v / 255; } return 1; };
  let best = 0; for (let c = 1; c < sum.length; c++) if (sum[c] / (count[c] || 1) > sum[best] / (count[best] || 1)) best = c;
  return { low: at(.1), mid: at(.5), high: at(.9), top: at(.99), glow: [(best % cells + .5) / cells, ((best / cells | 0) + .5) / cells] };
}
/** Small corrections that suit this photo, used under every look except the original. */
export function balance(a) {
  const ev = Math.log2(toLinear(.45) / Math.max(.002, toLinear(a.mid))) * .3, range = a.high - a.low;
  return { exposure: Math.round(clamp(ev, -.5, .7) * 50), highlights: a.top > .97 ? -14 : 0, shadows: a.low < .08 ? 10 : 0, contrast: range < .5 ? Math.round((.5 - range) * 60) : 0 };
}
/** A look's values for one photo. Dark photos are darkened less, so nothing important disappears. */
export function lookValues(id, a) {
  const look = lookById(id), out = {}; if (look.id === 'none') return out;
  const fix = balance(a), night = clamp((.34 - a.mid) / .26, 0, 1);
  for (const k of KEYS) out[k] = (look.set[k] || 0) + (fix[k] || 0) * (look.set.exposure < 0 && k === 'exposure' ? .4 : 1);
  for (const k of ['around', 'shape', 'vignette']) out[k] *= 1 - night * .45;
  if (out.exposure < 0) out.exposure *= 1 - night * .8;
  return out;
}
/** Every control's final value. */
export function values(edit, a) {
  const from = lookValues(edit.look, a), out = {}, s = clamp((edit.strength ?? 100) / 100, 0, 1.5);
  for (const k of KEYS) { const c = controlById(k); out[k] = clamp((from[k] || 0) * s + (edit.delta?.[k] || 0), c?.min ?? 0, 100); }
  out.pair = pairById(edit.pair || lookById(edit.look).pair); return out;
}
/** Set one control to a value: remembers only the difference from the look, so changing the strength keeps it. */
export function withValue(edit, a, key, v) {
  const at = values({ ...edit, delta: { ...edit.delta, [key]: 0 } }, a)[key], delta = { ...edit.delta }, d = Math.round(v - at);
  if (d) delta[key] = d; else delete delta[key];
  return { ...edit, delta };
}
export const isPlain = (edit, a = { low: .1, mid: .45, high: .9, top: .95, glow: [.5, .1] }) => !edit || (edit.look === 'none' || !edit.look || !edit.strength) && KEYS.every(k => !values({ ...edit, look: 'none' }, a)[k]);
export const usesSubject = v => !!(v.light || v.around || v.blur || v.pop || v.beam);
/** Where the beam starts when nobody has chosen: the brightest part of the photo, pushed to the edge it is nearest to. */
export function sunFor(a, subject) {
  let [x, y] = a.glow; const [sx, sy] = subject || [.5, .55];
  if (Math.hypot(x - sx, y - sy) < .22) { x = sx < .5 ? .95 : .05; y = .04; }
  const d = [x, 1 - x, y, 1 - y], i = d.indexOf(Math.min(...d));
  return [[.03, y], [.97, y], [x, .03], [x, .97]][i];
}
/** The part of an edit that makes sense on another photo. */
export const portable = e => ({ look: e.look, strength: e.strength, delta: { ...e.delta }, pair: e.pair });

/** Points were chosen on the old crop. Find the same places on a new one. w, h: size of the whole photo. */
export function moveToCrop(edit, from, to, w, h) {
  const F = { x: 0, y: 0, w: 1, h: 1, angle: 0, rot: 0 }, a = { ...F, ...from }, b = { ...F, ...to };
  const size = r => r.rot % 2 ? [h, w] : [w, h], turn = r => (r.angle || 0) * Math.PI / 180 + r.rot * Math.PI / 2;
  const spin = (x, y, t) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
  const go = p => { if (!p) return p; const [W, H] = size(a), [W2, H2] = size(b), [bx, by] = spin((a.x + p[0] * a.w - .5) * W, (a.y + p[1] * a.h - .5) * H, turn(b) - turn(a)); return [(bx / W2 + .5 - b.x) / b.w, (by / H2 + .5 - b.y) / b.h].map(v => clamp(v, -.2, 1.2)); };
  const wide = r => Math.min(r.w * size(r)[0], r.h * size(r)[1]);
  const subject = go(edit.subject); return { ...edit, subject: subject && subject.map(v => clamp(v, 0, 1)), also: (edit.also || []).map(go).filter(p => p.every(v => v > 0 && v < 1)), sun: go(edit.sun)?.map(v => clamp(v, 0, 1)) || null, reach: clamp(edit.reach * wide(a) / wide(b), .08, .8) };
}
