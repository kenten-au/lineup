import test from 'node:test';
import assert from 'node:assert/strict';
const box = new Map(); globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
const { MOMENTS, momentById, runOf, keepRun, endRun, nextShot, shotURL, taken } = await import('../js/data/moments.js');
const { STYLES, styleById } = await import('../js/data/styles.js');
const { lookById, usesSubject, lookValues, controlById } = await import('../js/photos/looks.js');

test('every occasion is short, and every shot is real', () => {
  assert.ok(MOMENTS.length <= 6, 'more than one glance');
  for (const m of MOMENTS) {
    assert.ok(m.shots.length >= 3 && m.shots.length <= 4, m.id);
    for (const s of m.shots) { assert.ok(styleById(s.style)?.overlays.includes(s.guide), `${m.id}: ${s.style} ${s.guide}`); assert.ok(s.name.length < 24); }
    assert.equal(new Set(m.shots.map(s => s.ref)).size, m.shots.length, `${m.id}: the same example twice`);
    assert.ok(STYLES.some(s => Object.values(s.shots).includes(m.cover)), `${m.id}: cover ${m.cover}`);
  }
  assert.equal(new Set(MOMENTS.map(m => m.cover)).size, MOMENTS.length);
});
test('the finish is gentle and never waits for the large subject finder', () => {
  const a = { low: .1, mid: .45, high: .9, top: .95, glow: [.5, .1] };
  for (const m of MOMENTS) { assert.equal(lookById(m.finish.look).id, m.finish.look); assert.ok(!usesSubject(lookValues(m.finish.look, a)), m.id); for (const [k, v] of Object.entries(m.finish.delta)) { assert.ok(controlById(k), k); assert.ok(Math.abs(v) <= 15); } }
});
test('the list goes forward, comes back for skipped shots, and then ends', () => {
  const m = momentById('dinner'), run = runOf('dinner');
  assert.equal(nextShot(m, run), 0); run.photos[1] = 'b'; assert.equal(nextShot(m, run, 2), 2); run.photos[2] = 'c'; run.photos[3] = 'd';
  assert.equal(nextShot(m, run, 4), 0); run.photos[0] = 'a'; assert.equal(nextShot(m, run), -1);
  run.extra = ['x']; assert.deepEqual(taken(m, run), ['a', 'b', 'c', 'd', 'x']);
  assert.equal(shotURL(m, 1), '#/camera/drinks?moment=dinner&step=1&overlay=centre');
});
test('an interruption keeps the set, another day starts fresh', () => {
  keepRun({ id: 'trip', photos: { 0: 'a' } }); assert.equal(runOf('trip').photos[0], 'a'); assert.deepEqual(runOf('pet').photos, {});
  box.set('lineup.moment', JSON.stringify({ id: 'trip', at: Date.now() - 2 * 864e5, photos: { 0: 'a' } })); assert.deepEqual(runOf('trip').photos, {});
  box.set('lineup.moment', '{broken'); assert.deepEqual(runOf('trip').photos, {}); keepRun({ id: 'trip', photos: { 0: 'a' } }); endRun(); assert.deepEqual(runOf('trip').photos, {});
});

const { findTarget } = await import('../js/camera/coach.js');
test('on a full table the coach follows the food, not the bottle next to it', () => {
  const objects = [{ label: 'bottle', x: .03, y: .2, w: .2, h: .6 }, { label: 'bowl', x: .4, y: .6, w: .3, h: .2 }, { label: 'wine glass', x: .7, y: .3, w: .1, h: .3 }];
  assert.ok(Math.abs(findTarget({ objects }, styleById('food').coach).x - .55) < 1e-9); assert.ok(findTarget({ objects }, styleById('drinks').coach).x < .2);
  assert.equal(findTarget({ objects: objects.slice(0, 1) }, styleById('food').coach), null);
});
