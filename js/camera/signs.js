// What to draw on the picture instead of a sentence. Pure functions: no DOM, so tests/signs.test.mjs can check every rule.
//
// An arrow always shows where the PHONE goes, seen from the person holding it. It gets shorter on the way and is gone when the
// subject is in place. Things an arrow can't show (distance, tilt, light) get a picture and one or two words.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DIRECTIONS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export const ZOOMS = [.5, 1, 2, 5];
export const zoomStops = range => range ? ZOOMS.filter(v => v >= range.min - .01 && v <= range.max + .01) : [];

/** How far off the subject may be before the coach stops asking. Matches the limits in coach.js once a message is on screen. */
const slack = (id, style) => ({ look: .03, line: .04, eyes: .066, height: .2 }[id]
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
 * m: the coach's message. see: { target, tilt, selfie, zoom, stops, base, stuck }
 * The coach holds a message for a moment, so it stays calm. The sign follows the phone at once: 'there' means stop, this part is right.
 * → null or { type: 'ok' | 'there' | 'arrow' | 'size' | 'turn' | 'tilt' | 'badge', ... }
 */
export function signFor(m, see, style) {
  if (!m || m.kind === 'tip') return null;
  if (m.ok) return { type: 'ok' };
  const { target = null, tilt = null, selfie = false } = see, size = style.coach.size, t = style.coach.target;
  if (DIRECTIONS[m.go]) { const { x, y } = toGo(m, target, style, selfie); return !x && !y ? { type: 'there' } : { type: 'arrow', x, y }; }
  if (m.go === 'back' || m.go === 'closer') {
    if (target && size && (m.id === 'back' ? target.size <= size[1] : m.id === 'closer' && (['pet', 'object'].includes(t) ? Math.max(target.box?.w || 0, target.box?.h || 0) >= size[0] * .8 : target.size >= size[0] * 1.02))) return { type: 'there' };
    const lens = lensFor(m.go, { ...see, target: t }), out = m.go === 'closer';
    const walk = selfie ? (out ? 'Phone closer' : 'Phone further') : out ? 'Closer' : 'Step back';
    const now = target?.size || .3, scale = !size ? (out ? 1.3 : .75) : out ? clamp(size[0] * 1.15 / now, 1.2, 1.7) : m.id === 'back' ? clamp(size[1] * .9 / now, .55, .85) : .78;
    return { type: 'size', go: m.go, box: target?.box || null, scale, icon: selfie ? 'smartphone' : lens?.now ? 'search' : 'footprints', word: lens?.now ? `Tap ${lens.to}x` : lens ? `${walk}, or tap ${lens.to}x` : walk, lens: lens?.to ?? null };
  }
  if (m.go === 'turn-cw' || m.go === 'turn-ccw') return tilt && Math.abs(tilt.roll) < (style.coach.strictLevel ? .9 : 1.5) ? { type: 'there' } : { type: 'turn', cw: tilt ? tilt.roll > 0 : m.go === 'turn-cw' };
  if (m.id === 'upright' && tilt && !tilt.flat && Math.abs(tilt.pitch) < (style.coach.strictLevel ? 5 : 12)) return { type: 'there' };
  if (['tilt-up', 'tilt-down', 'flat'].includes(m.go)) return { type: 'tilt', from: clamp((tilt?.pitch ?? (selfie ? 40 : -40)) * (selfie ? 1 : -1), -78, 78), to: m.go === 'flat' ? 78 : 0, word: { 'tilt-up': 'Tilt up', 'tilt-down': 'Tilt down', flat: 'Hold it flat' }[m.go] };
  if (m.go === 'still') return HOLD_STILL;
  if (m.go === 'light') return { type: 'badge', icon: 'sun', word: LIGHT[m.id] };
  if (m.go === 'find') { const [icon, word] = m.id === 'everyone' ? ['users', 'Get everyone in'] : selfie && t !== 'pet' && t !== 'object' ? ['user', 'Get in the picture'] : FIND[t]; return { type: 'badge', icon, word }; }
  return null;
}
export const HOLD_STILL = { type: 'badge', icon: 'hand', word: 'Hold still' };

/**
 * Brightness that looks after itself: one small step per look, in stops. The phone already meters the scene, so this only helps
 * when a face stays in the dark, and stops well before it changes how someone's skin looks.
 * light: as measured with `ev` applied. own: the camera itself takes the setting, so darkening really brings detail back.
 */
export function autoLight(ev, light, style, own = false) {
  const step = v => Math.round(v * 10) / 10, face = light?.subject ?? null, want = style.coach.light;
  if (!light) return ev;
  if (want === 'face' && face !== null) {
    const dark = face < .22 || (face < .28 && light.brightness - face > .16), top = light.clippedLight > .15 ? .4 : .7;
    if (dark && ev < top) return step(ev + .1);
    if (ev > 0 && (face > .36 || ev > top)) return step(ev - .1);
    return ev;
  }
  if (want === 'drama' && own) {
    if (light.clippedLight > .06 && ev > -1) return step(ev - .1);
    if (light.clippedLight < .01 && ev < 0) return step(ev + .1);
    return ev;
  }
  return ev > 0 ? step(ev - .1) : ev < 0 ? step(ev + .1) : ev;
}
