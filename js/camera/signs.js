// What to draw on the picture instead of a sentence. Pure functions: no DOM, so tests/signs.test.mjs can check every rule.
//
// An arrow always shows where the PHONE goes, seen from the person holding it. It gets shorter on the way and is gone when the
// subject is in place. Things an arrow can't show (distance, light) get a picture and one or two words.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DIRECTIONS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export const ZOOMS = [.5, 1, 2, 5];
export const zoomStops = range => range ? ZOOMS.filter(v => v >= range.min - .01 && v <= range.max + .01) : [];

/** How far off the subject may be before the coach stops asking. Matches the limits in coach.js once a message is on screen. */
const slack = (id, style) => ({ centre: .02, look: .03, line: .04, eyes: .066, height: .2 }[id]
  ?? (style.coach.target === 'people' ? .18 : style.coach.place === 'side' ? .13 : { centre: .09, thirds: .2, either: .24 }[style.coach.place] ?? .1));

/** → { x, y } still to go, as shares of the picture. x > 0: phone to the right. y > 0: phone down. */
function toGo(m, target, style, selfie) {
  const want = m.want, eyes = target?.face?.eyes?.[1], c = style.coach, out = { x: 0, y: 0 };
  const rest = (d, free) => Math.sign(d) * Math.max(0, Math.abs(d) - free);
  if (!want || !target) { const [x, y] = DIRECTIONS[m.go]; return { x: x * .15, y: y * .15 }; }
  if (want.x !== undefined) out.x = rest(target.x - want.x, slack(m.id, style)) * (selfie ? -1 : 1);
  if (want.y !== undefined) out.y = rest((m.id === 'eyes' ? eyes ?? target.y : target.y) - want.y, slack(m.id, style));
  // Both ways at once saves a second instruction: one slanted arrow.
  else if (c.eyeLine && c.target === 'face' && eyes !== undefined && Math.abs(eyes - c.eyeLine) > .11) out.y = rest(eyes - c.eyeLine, slack('eyes', style));
  return out;
}

/** The lens button to tap, or null. Going back to the lens this shot is meant for comes first; another lens only when walking hasn't helped. */
export function lensFor(go, { zoom, stops = [], base = 1, stuck = 0, target = 'face', selfie = false }) {
  if (selfie || !zoom || stops.length < 2 || !['back', 'closer'].includes(go)) return null;
  const closest = v => stops.reduce((a, s) => Math.abs(Math.log(s / v)) < Math.abs(Math.log(a / v)) ? s : a);
  const own = closest(base);
  if (go === 'back') {
    if (zoom > own * 1.25) return { to: own, now: true };
    // Half zoom bends faces and close things, so it is only offered for groups and whole bodies.
    const wide = stops.filter(s => s < zoom * .8).at(-1);
    return stuck > 4000 && wide && ['people', 'person'].includes(target) ? { to: wide, now: false } : null;
  }
  if (zoom < own * .8) return { to: own, now: true };
  const long = stops.find(s => s > zoom * 1.25);
  return stuck > 4000 && long ? { to: long, now: false } : null;
}

const LIGHT = { backlit: 'Turn to the light', 'dark-face': 'More light', dark: 'More light', harsh: 'Find shade', bright: 'Too bright' };
const FIND = { face: ['user', 'Find their face'], people: ['users', 'Find their faces'], person: ['person-standing', 'Find the person'], pet: ['hand', 'Tap your pet'], object: ['hand', 'Tap your subject'] };

/**
 * m: the coach's message. see: { target, selfie, zoom, stops, base, stuck }
 * The coach holds a message for a moment, so it stays calm. The sign follows the phone at once: 'there' means stop, this part is right.
 * → null or { type: 'ok' | 'there' | 'arrow' | 'size' | 'badge', ... }
 */
export function signFor(m, see, style) {
  if (!m || m.kind === 'tip') return null;
  if (m.ok) return { type: 'ok', word: 'Ready' };
  const { target = null, selfie = false } = see, size = style.coach.size, t = style.coach.target;
  if (DIRECTIONS[m.go]) { const { x, y } = toGo(m, target, style, selfie); return !x && !y ? { type: 'there' } : { type: 'arrow', x, y }; }
  if (m.go === 'back' || m.go === 'closer') {
    if (target && size && (m.id === 'back' ? target.size <= size[1] : m.id === 'closer' && (['pet', 'object'].includes(t) ? Math.max(target.box?.w || 0, target.box?.h || 0) >= size[0] * .8 : target.size >= size[0] * 1.02))) return { type: 'there' };
    const lens = lensFor(m.go, { ...see, target: t }), out = m.go === 'closer';
    const walk = selfie ? (out ? 'Phone closer' : 'Phone further') : out ? 'Closer' : 'Step back';
    const now = target?.size || .3, scale = !size ? (out ? 1.3 : .75) : out ? clamp(size[0] * 1.15 / now, 1.2, 1.7) : m.id === 'back' ? clamp(size[1] * .9 / now, .55, .85) : .78;
    return { type: 'size', go: m.go, box: target?.box || null, scale, icon: selfie ? 'smartphone' : lens?.now ? 'search' : 'footprints', word: lens?.now ? `Tap ${lens.to}x` : lens ? `${walk}, or tap ${lens.to}x` : walk, lens: lens?.to ?? null };
  }
  if (m.go === 'flat') return { type: 'badge', icon: 'smartphone', word: 'Hold it flat' };
  if (m.go === 'still') return HOLD_STILL;
  if (m.go === 'light') return { type: 'badge', icon: 'sun', word: LIGHT[m.id] };
  if (m.go === 'find') { const [icon, word] = m.id === 'everyone' ? ['users', 'Get everyone in'] : selfie && t !== 'pet' && t !== 'object' ? ['user', 'Get in the picture'] : FIND[t]; return { type: 'badge', icon, word }; }
  return null;
}
export const HOLD_STILL = { type: 'badge', icon: 'hand', word: 'Hold still' };

/** Where the light should be, in stops, for a picture without any change. The numbers come from about 500 professional photos: their
 *  subjects sit around .4 and three out of four stay under .55, while a phone likes everything bright. So a bright subject comes down a
 *  little, and only a face or a thing that is lost in front of a bright background goes up, by less.
 *  Without a subject the whole picture counts, and how bright it may be depends on the kind (coach.top): a night has to stay a night.
 *  Changes under a quarter stop are left out, so in practice a face is turned down from about .55. lit: it is already turned up. */
function wanted({ whole, face, thing, white, contrast }, { coach, any }, own, lit) {
  const top = coach.top ?? .5, moody = coach.light === 'night' || coach.light === 'drama', blank = white > .15;
  const up = (b, to, most) => Math.min(blank ? Math.max(.26, most * .75) : most, 2.2 * Math.log2(to / Math.max(b, .02)) * .6), down = (b, from, most) => b > from ? Math.max(-most, 2.2 * Math.log2(from / b) * .6) : 0;
  if (face !== null && ['face', 'person', 'people'].includes(coach.target)) return face < .22 || (face < .28 && whole - face > .16) ? up(face, .3, coach.light === 'face' ? .4 : .3) : down(face, .48, .5);
  if (moody) {   // never brighter: the dark is the point. Where the camera itself can do it, the lamps get their detail back
    const calm = thing === null ? down(whole, top, white > .05 ? .3 : .4) : down(thing, .5, .5);
    return own && coach.light === 'drama' ? Math.min(calm, -Math.min(1, white * 12)) : calm;
  }
  if (thing !== null) return thing < .22 && whole - thing > .16 ? up(thing, .3, .3) : down(thing, .5, .5);
  // A view has no subject to wait for. Dark all over, or dark under a sky that is plain white anyway: a little brighter. Dark with bright parts, like lit windows, is a choice and stays dark.
  if (coach.target === 'none' && !any) {
    const ground = (whole - white) / (1 - Math.min(white, .9));
    if (blank && ground < .24) return up(ground, .3, .3);
    if (whole < .17 && contrast < (lit ? .15 : .12)) return up(whole, .22, .3);
  }
  return own || !blank ? down(whole, top, .3) : 0;   // a burnt-out sky has nothing to bring back: darker only makes it gray
}
/**
 * Brightness that looks after itself: one small step per look, toward what the subject needs. A tap on an empty spot is not a subject.
 * light: as measured with `ev` applied: subject is the face, thing is any other subject. own: the camera itself takes the setting.
 */
export function autoLight(ev, light, style, own = false) {
  if (!light) return ev;
  const k = 2 ** (ev / 2.2), raw = v => v === null || v === undefined ? null : v / k;
  let goal = wanted({ whole: raw(light.brightness), face: raw(light.subject), thing: raw(light.thing), white: light.clippedLight, contrast: light.contrast }, style, own, ev > 0);
  if (Math.abs(goal) < (ev ? .15 : .25)) goal = 0;   // too little to see is not worth a change
  const gap = goal - ev; if (Math.abs(gap) < (goal ? .15 : .05)) return ev;
  return Math.round((ev + Math.sign(gap) * .1) * 10) / 10;
}
