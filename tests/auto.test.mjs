import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuto, difference, shift } from '../js/camera/auto.js';
import { createCoach } from '../js/camera/coach.js';
import { DEFAULTS, upgrade } from '../js/settings.js';
import { ANY, STYLES, styleById } from '../js/data/styles.js';

const good = { ok: true, shake: 1, moved: .03, changed: 1, sharp: .2 };
/** Feeds looks 150 ms apart and returns when it fired, or null. */
function run(auto, looks, from = 0) { let t = from, fired = null; for (const l of looks) { const r = auto.update(l, t); if (r.fire) { fired = t; break; } t += 150; } return fired; }
const many = (l, n = 20) => Array(n).fill(l);

test('it waits until the picture is lined up, still and sharp, and then for a moment more', () => {
  const at = run(createAuto(), many(good)); assert.ok(at >= 900 && at <= 1200, String(at));
  assert.equal(run(createAuto(), many({ ...good, ok: false }, 60)), null);
  assert.equal(run(createAuto(), many({ ...good, shake: 9 }, 60)), null, 'shaking');
  assert.equal(run(createAuto(), many({ ...good, moved: .6 }, 60)), null, 'something moves');
  assert.equal(run(createAuto(), many({ ...good, busy: true }, 60)), null, 'a menu is open');
});
test('without a motion sensor the picture itself has to be still', () => {
  assert.equal(run(createAuto(), many({ ...good, shake: null, moved: .27 }, 60)), null); assert.ok(run(createAuto(), many({ ...good, shake: null })) !== null);
});
test('one shake starts the wait again', () => {
  const at = run(createAuto(), [...many(good, 5), { ...good, shake: 20 }, ...many(good)]); assert.ok(at >= 900 + 6 * 150, String(at));
});
test('it waits for focus, but a plain scene that is never crisp still gets its photo', () => {
  const focusing = [.03, .05, .06, .08, .1].map(sharp => ({ ...good, sharp })), at = run(createAuto(), [...focusing, ...many(good)]); assert.ok(at >= 900 + 4 * 150, String(at));
  assert.ok(run(createAuto(), many({ ...good, sharp: .04 })) !== null);
  const auto = createAuto(); run(auto, many({ ...good, ok: false }, 6)); assert.equal(run(auto, many({ ...good, sharp: .05 }, 10), 900), null, 'it was sharper a moment ago');
});
test('it says why when only the shaking is in the way', () => {
  const auto = createAuto(); let why = null; for (let t = 0; t < 1500; t += 150) why = auto.update({ ...good, shake: 12 }, t).why; assert.equal(why, 'still');
});
test('the same picture is taken once; a new pose gets a new photo', () => {
  const auto = createAuto(), at = run(auto, many(good)); auto.taken(at);
  assert.equal(run(auto, many({ ...good, changed: .01 }, 80), at + 150), null); assert.ok(run(auto, many({ ...good, changed: .08 }), at + 12000) !== null);
});
test('movement counts the same in a busy and in a calm picture', () => {
  const scene = (dx, contrast) => Float32Array.from({ length: 768 }, (_, i) => 120 + contrast * Math.sin((i % 32 + dx) / 3) * Math.cos(Math.floor(i / 32) / 4));
  for (const contrast of [60, 12]) { assert.ok(shift(scene(0, contrast), scene(.05, contrast)) < .08); assert.ok(shift(scene(0, contrast), scene(.8, contrast)) > .35, String(contrast)); }
  assert.ok(shift(scene(0, 60), scene(0, 60).map(v => v * 1.2)) < .02, 'more light');
});
test('one look that wavers does not take the same picture again', () => {
  const auto = createAuto(), at = run(auto, many(good)); auto.taken(at); const calm = { ...good, changed: .01 };
  assert.equal(run(auto, [...many(calm, 15), { ...calm, ok: false }, { ...calm, ok: false }, ...many(calm, 30)], at + 150), null);
  assert.ok(run(auto, [...many({ ...calm, ok: false }, 8), ...many(calm)], at + 9000) !== null, 'looking away and back does');
});
test('more light is not movement', () => {
  const a = Float32Array.from({ length: 768 }, (_, i) => 60 + i % 90), b = a.map(v => v * 1.2), c = a.map((_, i) => 60 + (i + 30) % 90);
  assert.ok(difference(a, b) < .002); assert.ok(difference(a, c) > .05); assert.equal(difference(null, a), 1);
});

const face = (x = .4, w = .22) => ({ x, y: .25, w, h: w * .9, score: .9, eyes: [x + w / 2, .36], turn: 0 });
const see = faces => ({ faces, objects: [], light: { brightness: .5, subject: faces.length ? .5 : null, clippedLight: 0 }, tilt: null, shake: 1, selfie: false, tap: null, vision: true });
function watch(coach, faces, n = 14, t0 = 0) { let m; for (let i = 0; i < n; i++) m = coach.update(see(faces), t0 += 150); return [m, t0]; }
test('any photo follows whoever shows up, and lets go again', () => {
  const coach = createCoach(ANY); let [m, t] = watch(coach, []); assert.ok(m.ok); assert.equal(coach.style.coach.target, 'none');
  [, t] = watch(coach, [face()], 14, t); assert.equal(coach.style.coach.target, 'face'); assert.ok(coach.target);
  [m, t] = watch(coach, [face(-.02)], 20, t); assert.ok(!m.ok, 'a cut face gets help');
  [, t] = watch(coach, [face(.2, .15), face(.6, .15)], 14, t); assert.equal(coach.style.coach.target, 'people');
  watch(coach, [], 30, t); assert.equal(coach.style.coach.target, 'none');
});
test('a selfie uses the front camera, and friends count too', () => {
  const s = styleById('selfie'); assert.equal(s.facing, 'user'); const coach = createCoach(s); assert.equal(coach.style.coach.target, 'face');
  watch(coach, [face(.2, .18), face(.6, .18)]); assert.equal(coach.style.coach.target, 'people');
});
test('a selfie may turn the face; a portrait gets space to look into', () => {
  const turned = { ...face(.55), turn: .8 }, says = id => { const c = createCoach(styleById(id)); return watch(c, [turned])[0].id; };
  assert.notEqual(says('selfie'), 'look'); assert.equal(says('portrait'), 'look');
});
test('it stops asking for a subject after a while', () => {
  const c = createCoach(styleById('food')); let m; for (let t = 0; t < 900; t += 150) m = c.update(see([]), t); assert.equal(m.id, 'find'); for (let t = 900; t < 12000; t += 150) m = c.update(see([]), t); assert.ok(m.ok);
});
test('auto is on by default, also for someone whose saved settings are older, and stays off once chosen', () => {
  assert.equal(DEFAULTS.auto, true); assert.equal(upgrade({ auto: false, voice: true }).auto, true); assert.equal(upgrade({ auto: false, voice: true }).voice, true);
  assert.equal(upgrade({ ...upgrade({}), auto: false }).auto, false);
});
test('any photo is not a lesson, so it is not in the list', () => { assert.ok(!STYLES.includes(ANY)); assert.equal(styleById('any'), ANY); });
