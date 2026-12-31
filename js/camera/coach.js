// The live coach. Pure functions: no DOM, no camera, so tests/coach.test.mjs can check every rule.
//
// Directions: positions are fractions of the camera's own picture, never the mirrored preview.
// Moving the phone toward the camera's right shifts the subject left in that picture. With the back camera the holder's
// right is the camera's right. With the selfie camera the holder faces the lens, so left and right swap.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const PETS = new Set(['cat', 'dog', 'bird', 'horse', 'sheep', 'cow', 'bear', 'elephant', 'zebra', 'giraffe']);
const SCENERY = new Set(['person', 'dining table', 'chair', 'couch', 'bed', 'bench', 'refrigerator', 'oven', 'sink']);
/** What counts as the subject for shots of one kind of thing. A dinner table is full of bottles, glasses and forks. */
export const THINGS = { food: new Set(['bowl', 'cake', 'pizza', 'sandwich', 'hot dog', 'donut', 'apple', 'orange', 'banana', 'broccoli', 'carrot']), drink: new Set(['wine glass', 'cup', 'bottle', 'vase', 'bowl']) };
const deg = r => r * 180 / Math.PI, rad = d => d * Math.PI / 180;

/** DeviceOrientation angles → { roll, pitch, flat, flatX, flatY } in degrees.
 *  roll > 0: the right side of the phone is higher. pitch > 0: the lens points up; -90: straight down.
 *  spin: the same as roll, but all the way round: 90 is the screen lying on its left side. */
export function tiltFrom(beta, gamma, screenAngle = 0, selfie = false) {
  if (beta === null || gamma === null || beta === undefined || gamma === undefined) return null;
  const b = rad(beta), g = rad(gamma), a = rad(screenAngle);
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);   // "up" as the phone sees it
  const right = ux * Math.cos(a) - uy * Math.sin(a), top = ux * Math.sin(a) + uy * Math.cos(a);
  const pitch = deg(Math.asin(clamp(selfie ? uz : -uz, -1, 1))), full = deg(Math.atan2(right, top));
  return { spin: full, roll: full - Math.round(full / 90) * 90, pitch, flat: Math.abs(pitch) > 60, flatX: deg(Math.asin(clamp(right, -1, 1))), flatY: deg(Math.asin(clamp(top, -1, 1))) };
}
/** Quarter turns between the screen and the ground: 0 when the page turned along with the phone, otherwise rotation lock is on.
 *  Pointing steeply down says nothing about the sides, so then the last answer stays. */
export function quarterOf(tilt, last = 0) {
  if (!tilt || Math.abs(tilt.pitch) > 50) return last;
  const q = Math.round(tilt.spin / 90), off = Math.abs(tilt.spin - q * 90);
  return off < 30 ? (q + 4) % 4 : last;
}
export const isLevel = (tilt, strict = false) => !!tilt && (tilt.flat ? Math.hypot(tilt.flatX, tilt.flatY) < 3 : Math.abs(tilt.roll) < (strict ? 1 : 1.5));

const mid = b => [b.x + b.w / 2, b.y + b.h / 2];
const near = (b, p) => { const [x, y] = mid(b); return Math.hypot(x - p.x, y - p.y); };
const around = (b, p) => p.x >= b.x - .04 && p.x <= b.x + b.w + .04 && p.y >= b.y - .04 && p.y <= b.y + b.h + .04;
const big = (a, b) => b.w * b.h - a.w * a.h;
/** Several candidates: the tapped one, else the one we were already following, else the largest. */
function choose(list, tap, last) {
  if (!list.length) return null;
  if (tap) { const hit = list.filter(b => around(b, tap)).sort((a, b) => a.w * a.h - b.w * b.h)[0]; if (hit) return hit; }
  const best = [...list].sort(big)[0];
  if (last) { const same = [...list].sort((a, b) => near(a, last) - near(b, last))[0]; if (near(same, last) < .15 && same.w * same.h > best.w * best.h * .5) return same; }
  return best;
}
const union = l => { const x = Math.min(...l.map(b => b.x)), y = Math.min(...l.map(b => b.y)); return { x, y, w: Math.max(...l.map(b => b.x + b.w)) - x, h: Math.max(...l.map(b => b.y + b.h)) - y }; };

/** What the coach is looking at: { box, face, faces, size, point } or null. */
export function findTarget({ faces = [], objects = [], tap = null }, coach, last = null) {
  const at = last && { x: last.x, y: last.y };
  const make = (box, o = {}) => ({ box, face: null, faces, size: box.h, x: mid(box)[0], y: mid(box)[1], ...o });
  if (coach.target === 'face') { const f = choose(faces, tap, at); return f && make(f, { face: f }); }
  if (coach.target === 'people') { if (!faces.length) return null; const box = union(faces); return make(box, { face: [...faces].sort(big)[0], size: faces.reduce((s, f) => s + f.h, 0) / faces.length }); }
  if (coach.target === 'person') {
    const p = choose(objects.filter(o => o.label === 'person'), tap, at);
    if (p) return make(p, { face: choose(faces.filter(f => around(p, { x: mid(f)[0], y: mid(f)[1] })), null, null) });
    const f = choose(faces, tap, at); if (!f) return null;     // guess the body from the face
    const x = clamp(f.x - f.w, 0, 1), y = clamp(f.y - f.h * .4, 0, 1);
    return make({ x, y, w: clamp(f.x + 2 * f.w, 0, 1) - x, h: Math.min(1 - y, f.h * 9) }, { face: f, guessed: true });
  }
  if (coach.target === 'pet') { const p = choose(objects.filter(o => PETS.has(o.label)), tap, at); if (p) return make(p); }
  if (coach.target === 'object') { const p = choose(objects.filter(o => coach.things ? THINGS[coach.things].has(o.label) : !SCENERY.has(o.label)), tap, at); if (p && (!tap || around(p, tap))) return make(p); }
  return tap ? { box: null, face: null, faces, size: null, x: tap.x, y: tap.y, point: true } : null;
}

/** go: what the person does, for the signs on the picture: left, right, up, down, back, closer, light, still, flat, find.
 *  want: where the subject should end up, in the camera's own picture, so an arrow can shrink on the way there. */
const say = (id, kind, text, go = null, want = null) => ({ id, kind, text: text.text || text, go: text.go || go, want, ok: false });
const good = (text = 'Ready. Shoot now.') => ({ id: 'ok', kind: 'ok', text, ok: true });

/**
 * One instruction for one moment.
 * see: { faces, objects, light, tilt, shake (degrees per second)|null, selfie, tap, vision (false when detection can't run), skip:Set of kinds }
 * prev: id of the message on screen. Its limits are tighter, so it clears only once the problem is really fixed.
 */
export function evaluate(see, style, prev = null, target = undefined) {
  const c = style.coach, { light, tilt, selfie = false, shake = null, vision = true } = see;
  const t = target === undefined ? findTarget(see, c) : target, skip = see.skip || new Set();
  const lim = (id, v) => prev === id ? v * .6 : v, them = selfie ? 'your' : 'their', people = ['face', 'person', 'people'].includes(c.target);

  // 1. Light
  if (light && !skip.has('light')) {
    const face = t?.face && light.subject !== null && light.subject !== undefined ? light.subject : null;
    const more = (id, v, extra) => prev === id ? v + extra : v;
    if (c.light === 'face' && face !== null) {
      const behind = light.brightness - face;
      if (face < more('backlit', .34, .05) && behind > more('backlit', .16, -.05)) return say('backlit', 'light', selfie ? 'Turn so the bright light is in front of you' : 'Turn them so the light falls on their face', 'light');
      if (face < more('dark-face', .2, .04)) return say('dark-face', 'light', selfie ? 'Turn toward a window or lamp' : 'Move them closer to a window or lamp', 'light');
      if (face > more('harsh', .9, -.04)) return say('harsh', 'light', 'Move into the shade for softer light', 'light');
    } else if (c.light === 'drama') {   // dark is the point here, but the lit part has to keep its detail
      if (light.clippedLight > more('bright', .06, -.02)) return say('bright', 'light', 'Slide the brightness down until the bright part shows detail', 'light');
      if (light.brightness < more('dark', .035, .01)) return say('dark', 'light', 'Find one light, like a window or a lamp', 'light');
    } else if (c.light !== 'night') {
      if (light.brightness < more('dark', .13, .03)) return say('dark', 'light', c.target === 'none' ? 'It\'s dark here. Rest the phone on something still' : 'Find more light, like a window or lamp', 'light');
      if (light.clippedLight > more('bright', .35, -.07)) return say('bright', 'light', 'Point a little away from the brightest light', 'light');
    }
  }
  if (c.steady && !skip.has('steady') && shake !== null && shake > (prev === 'still' ? 3.5 : 5)) return say('still', 'steady', 'Hold still. Lean on a wall or rest the phone', 'still');

  // 2. Distance
  const b = t?.box, closer = selfie ? 'Bring the phone closer' : 'Move closer', back = selfie ? 'Hold the phone further away' : 'Step back';
  const looking = vision && c.target !== 'none';
  // Auto shoot zooms by itself: no walking while a zoom step can fix the size. A subject at the side would leave the picture, so that comes first.
  if (looking && t && see.zoom?.centre) { const dx = t.x - .5, dy = t.y - .5, why = 'so the camera can zoom in'; return Math.abs(dx) >= Math.abs(dy) ? say('centre', 'place', turn(dx > 0 ? 'right' : 'left', selfie, why), null, { x: .5 }) : say('centre', 'place', { text: `${dy > 0 ? 'Lower' : 'Raise'} the phone ${why}`, go: dy > 0 ? 'down' : 'up' }, null, { y: .5 }); }
  if (looking && t && b && c.size && !see.zoom?.fits) {
    const [lo, hi] = c.size, isThing = ['pet', 'object'].includes(c.target), up = b.y < .015, down = b.y + b.h > .985, left = b.x < .01, right = b.x + b.w > .99;
    if (c.target === 'people') {
      if (t.faces.some(f => f.x < lim('edge', .05) || f.x + f.w > 1 - lim('edge', .05))) return say('edge', 'distance', t.size > lo * 1.2 || b.w > .8 ? { text: `${back} so nobody is at the edge`, go: 'back' } : t.x < .5 ? turn('left', selfie, 'to bring everyone in') : turn('right', selfie, 'to bring everyone in'));
    } else if (c.target === 'face' && (left || right || up || down)) {
      if (t.size > lo * 1.4 || (left && right)) return say('cut', 'distance', `${back} to fit the whole face`, 'back');
      return say('cut', 'distance', left || right ? turn(left ? 'left' : 'right', selfie, 'to fit the whole face') : up ? { text: 'Raise the phone to fit the whole face', go: 'up' } : { text: 'Lower the phone to fit the whole face', go: 'down' });
    } else if (c.inside && !t.guessed && ((up && down) || (left && right))) return say('cut', 'distance', `${back} to fit ${c.target === 'person' ? 'head and feet' : 'all of it'}`, 'back');
    if (t.size > hi * (prev === 'back' ? 1 : 1.1)) return say('back', 'distance', selfie ? back : 'Step back a little', 'back');
    if (c.inside && !t.guessed && c.target !== 'people' && (up || down)) return say('cut', 'distance', t.size > (lo + hi) / 2 ? { text: `${back} to fit ${c.target === 'person' ? 'head and feet' : 'all of it'}`, go: 'back' } : up ? { text: 'Raise the phone to fit the top', go: 'up' } : { text: `Lower the phone to fit ${c.target === 'person' ? 'the feet' : 'the bottom'}`, go: 'down' });
    // A wide thing fills the picture sideways, and detection often finds only part of a thing.
    if ((isThing ? Math.max(b.w, b.h) : t.size) < lo * (isThing ? (prev === 'closer' ? .8 : .65) : prev === 'closer' ? 1.02 : .9)) return say('closer', 'distance', closer, 'closer');
  }

  // 3. How the phone is held is the person's own choice: upright, sideways or tilted. Only a photo from straight above asks for it.
  if (tilt && c.pitch === 'down' && !skip.has('level') && !(tilt.pitch < -60 && Math.hypot(tilt.flatX, tilt.flatY) <= lim('flat', 6))) return say('flat', 'level', 'Hold the phone flat above it', 'flat');

  // 4. Placement
  if (looking && !t && skip.has('nobody')) return good('Shoot when you like the picture.');
  if (looking && !t) {
    const text = { face: selfie ? 'Bring your face into the frame' : 'Point the phone at their face', people: 'Point the phone at everyone\'s faces', person: selfie ? 'Step into the frame' : 'Point the phone at the person', pet: 'Tap your pet on the screen', object: 'Fill the frame, then tap your subject' }[c.target];
    return say('find', 'find', text, 'find');
  }
  if (looking && t) {
    if (c.target === 'people' && t.faces.length < 2 && !skip.has('find')) return say('everyone', 'find', 'Get everyone in, facing the phone', 'find');
    const x = t.x, place = c.place, face = c.target === 'face' ? t.face : null;
    const move = (id, want, why) => say(id, 'place', turn(x > want ? 'right' : 'left', selfie, why), null, { x: want });
    // In a group, someone facing away is easily missed, so the middle is only a rough guess.
    const off = c.target === 'people' ? .22 : { centre: .13, thirds: .24, either: .28 }[place];
    if (off && Math.abs(x - .5) > off - (prev === 'side' ? .04 : 0)) return move('side', .5);
    if (face && c.look !== false && Math.abs(face.turn || 0) > (prev === 'look' ? .35 : .5) && (x - .5) * face.turn > 0 && Math.abs(x - .5) > (prev === 'look' ? .03 : .07)) return move('look', .5, `to leave space where ${selfie ? 'you' : 'they'} look`);
    if (place === 'side' && Math.abs(x - .5) < (prev === 'line' ? .13 : .1)) return move('line', x <= .5 ? .33 : .67, `to put ${selfie ? 'yourself' : c.target === 'person' ? 'them' : 'it'} on a side line`);
    if (place === 'side' && Math.abs(x - .5) > .32 - (prev === 'side' ? .04 : 0)) return move('side', x < .5 ? .33 : .67);
    const eyes = face?.eyes?.[1];
    if (c.eyeLine && eyes !== undefined && Math.abs(eyes - c.eyeLine) > lim('eyes', .11)) return say('eyes', 'place', eyes > c.eyeLine ? `Lower the phone, so ${them} eyes reach the upper line` : 'Raise the phone, to leave space above the head', eyes > c.eyeLine ? 'down' : 'up', { y: c.eyeLine });
    if (!face && !people && place !== 'side' && Math.abs(t.y - .5) > (prev === 'height' ? .2 : .26)) return say('height', 'place', t.y > .5 ? 'Lower the phone a little' : 'Raise the phone a little', t.y > .5 ? 'down' : 'up', { y: .5 });
  }
  if (c.steady) return good('Steady. Shoot now and stay still.');
  if (!vision && c.target !== 'none') return { id: 'manual', kind: 'tip', text: '', ok: false };
  return good();
}
/** side = the side of the camera's picture the subject is on. The phone moves toward it. */
function turn(side, selfie, why) { const hand = selfie ? (side === 'left' ? 'right' : 'left') : side; return { text: `Move the phone ${hand}${why ? ' ' + why : ' a little'}`, go: hand }; }

/** Keeps the message calm: 3 of the last 5 looks must agree, and each message stays at least `hold` ms. */
export function createCoach(style, { hold = 1200, need = 3, patience = 7000, snooze = 20000 } = {}) {
  let shown = null, since = 0, recent = [], last = null, lastSeen = 0, scene = 'none', wants = []; let plain = style; const quiet = new Map();
  /** Some kinds change with what is in the picture: nobody, one face or several. Three looks in a row must agree. */
  function follow(faces) {
    const n = faces.length > 1 ? 'many' : faces.length ? 'one' : 'none'; wants.push(n); if (wants.length > 4) wants.shift();
    if (n === scene || wants.length < 3 || !wants.slice(n === 'none' ? -4 : -3).every(w => w === n)) return;
    scene = n; style = plain.scenes[n] ? { ...plain, coach: plain.scenes[n] } : plain; recent = []; last = null;
  }
  return {
    get current() { return shown; },
    /** When the message on screen appeared. */
    get since() { return since; },
    get target() { return last; },
    /** The rules in use right now. */
    get style() { return style; },
    /** Happy, and still happy in the newest looks. The message alone can be a second old. */
    get sure() { return !!shown?.ok && recent.length > 2 && recent.slice(-3).every(r => r.ok); },
    /** The camera zoomed by itself: the same subject is now somewhere else in the picture. */
    zoomed(k) { if (last) last = { ...last, x: .5 + (last.x - .5) * k, y: .5 + (last.y - .5) * k }; recent = []; },
    reset() { shown = null; recent = []; last = null; scene = 'none'; wants = []; style = plain; quiet.clear(); },
    /** Auto detect found out what it is: go on with the rules of that kind. */
    use(s) { if (s === plain) return; plain = style = s; scene = 'none'; wants = []; recent = []; last = null; },
    update(see, now) {
      if (plain.scenes) follow(see.faces || []);
      // Some things can't be fixed, like the light in a room, or aren't wanted. Say it, wait, then help with the rest.
      if (shown && ['light', 'find', 'level', 'steady'].includes(shown.kind) && shown.id !== 'find' && now - since > patience) quiet.set(shown.kind, now + snooze);
      // Nothing recognised: ask once, then let them shoot instead of repeating it.
      if (shown?.id === 'find' && now - since > patience * .6) quiet.set('nobody', Infinity);
      const skip = new Set([...quiet].filter(([, until]) => until > now).map(([k]) => k));
      const t = findTarget(see, style.coach, now - lastSeen < 1500 ? last : null);
      if (t) { last = t; lastSeen = now; quiet.delete('nobody'); } else if (now - lastSeen > 1500) last = null;
      // A face lost for a moment (a blink, a turn) isn't gone.
      const next = evaluate({ ...see, skip }, style, shown?.id, t || (now - lastSeen < 600 ? last : null));
      recent.push(next); if (recent.length > 5) recent.shift();
      if (shown && next.id === shown.id && next.text === shown.text) return shown;
      const votes = recent.filter(r => r.id === next.id && r.text === next.text).length;
      if (votes >= need && (!shown || now - since >= hold)) { if (shown?.id !== next.id || shown.text !== next.text) since = now; shown = next; }
      return shown;
    },
  };
}

/** Would flash help right now? → { fire, text }. mode: 'off' | 'auto' | 'on' */
export function flashAdvice(style, { light = null, target = null, mode = 'auto', selfie = false } = {}) {
  const close = !!target?.face && target.face.h > .11, level = light ? (target?.face ? light.subject ?? light.brightness : light.brightness) : null;
  const dark = level !== null && level < .27, helps = close && dark && style.flash !== 'avoid', last = close && level !== null && level < .13;
  if (selfie) return { fire: false, text: 'There is no flash on this side. Face a window or lamp.' };
  if (mode === 'on') return { fire: true, text: helps || last ? 'Flash is on. It will help here.' : close || !target ? 'Flash is on. ' + style.flashTip : 'Flash is on, but they are too far away for it to help.' };
  if (mode === 'auto') return helps || last ? { fire: true, text: 'Flash will fire: the face is close and dark.' } : { fire: false, text: dark ? 'Flash stays off. ' + style.flashTip : 'Flash stays off. There is enough light.' };
  return { fire: false, text: helps ? 'Flash could help here: the face is close and dark.' : style.flashTip };
}
