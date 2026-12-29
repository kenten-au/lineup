import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../js/photos/critique.js';
import { inside, shrink, fitRatio, quarter, FULL } from '../js/photos/geometry.js';
import { styleById, STYLES } from '../js/data/styles.js';

const base = { w: 3024, h: 4032, brightness: .5, contrast: .2, clippedLight: 0, clippedDark: 0, looked: true, faces: 0, faceBoxes: [], face: null, subject: null, kind: null, subjectBrightness: null, surroundings: null, focus: null, tilt: null, tiltConfidence: 0 };
const withFace = (o = {}, more = {}) => { const face = { x: .36, y: .2, w: .28, h: .28, eyes: [.5, .32], ...o }; return { ...base, faces: 1, faceBoxes: [face], face, subject: face, kind: 'face', subjectBrightness: .55, surroundings: .5, ...more }; };
const withBox = (kind, box, more = {}) => ({ ...base, subject: box, kind, subjectBrightness: .5, surroundings: .5, ...more });
const portrait = styleById('portrait'), landmark = styleById('landmark'), full = styleById('full-body'), land = styleById('landscape'), night = styleById('night');

test('a good centred portrait gets praise and nothing to fix', () => {
  const r = judge(withFace(), portrait);
  assert.equal(r.good.length, 1); assert.deepEqual(r.next, []); assert.equal(r.crop, null);
});
test('centred is only questioned when the style wants the side', () => {
  const box = { x: .4, y: .3, w: .2, h: .6 };
  for (const s of STYLES.filter(s => s.coach.place !== 'side')) assert.ok(!judge(withBox('person', box), s).keys.includes('place'), s.id);
  assert.ok(judge(withBox('person', box), landmark).keys.includes('place'));
  assert.ok(!judge(withBox('person', { ...box, x: .12 }), landmark).keys.includes('place'));
});
test('dark face against a bright scene, with silhouette allowed', () => {
  const r = judge(withFace({}, { subjectBrightness: .15, surroundings: .7 }), portrait);
  assert.match(r.next[0], /silhouette/); assert.match(r.next[0], /light/);
});
test('dark is not a problem at night', () => {
  assert.deepEqual(judge({ ...base, brightness: .08, clippedDark: .3 }, night).next, []);
  assert.match(judge({ ...base, brightness: .08 }, land).next[0], /didn't mean/);
});
test('never more than two suggestions or one compliment', () => {
  const r = judge(withFace({ y: .55, h: .08, w: .07, eyes: [.4, .6] }, { subjectBrightness: .1, surroundings: .8, focus: .1, tilt: 4, tiltConfidence: .9, clippedLight: .3 }), portrait);
  assert.equal(r.next.length, 2); assert.ok(r.good.length <= 1);
});
test('focus is quiet when unknown or close', () => {
  assert.ok(!judge(withFace({}, { focus: .7 }), portrait).keys.includes('focus'));
  assert.ok(judge(withFace({}, { focus: .2 }), portrait).keys.includes('focus'));
});
test('tilt: silent without confidence, gives a straightening crop with it', () => {
  assert.deepEqual(judge({ ...base, tilt: 4, tiltConfidence: .3 }, land).next, []);
  const r = judge({ ...base, tilt: 3, tiltConfidence: .9 }, land);
  assert.match(r.next[0], /clockwise/); assert.equal(r.crop.angle, -3);
  assert.ok(inside(r.crop, -3, 3024, 4032)); assert.ok(r.crop.w > .85);
  assert.equal(judge({ ...base, tilt: .2, tiltConfidence: .9 }, land).headline, 'Nice and level');
});
test('cut-off feet', () => assert.match(judge(withBox('person', { x: .35, y: .1, w: .3, h: .9 }), full).next[0], /shoes/));
test('small face suggests a crop that keeps it, unless too few pixels', () => {
  const f = withFace({ x: .45, y: .4, w: .08, h: .09, eyes: [.49, .43] }), r = judge(f, portrait);
  assert.ok(r.keys.includes('small')); assert.ok(r.crop.w >= .5 && r.crop.w < .92);
  assert.ok(r.crop.x <= .45 && r.crop.x + r.crop.w >= .53);
  assert.equal(judge({ ...f, w: 900, h: 1200 }, portrait).crop, null);
});
test('no style and no detection still works', () => {
  const r = judge(base, null); assert.ok(r.headline); assert.deepEqual(r.next, []);
  assert.ok(judge(base, portrait).note);
});
test('no scores and one sentence each', () => {
  for (const s of STYLES) for (const t of [...judge(withFace({}, { subjectBrightness: .1, surroundings: .8, focus: .1 }), s).next, ...judge(withFace(), s).good]) { assert.ok(!/\d+\s*(%|\/|out of)/.test(t)); assert.equal(t.match(/\.(\s|$)/g).length, 1); }
});
test('crop maths', () => {
  const r = shrink(FULL, 10, 4000, 3000); assert.ok(inside(r, 10, 4000, 3000)); assert.ok(Math.abs(r.w - r.h) < 1e-9);
  const q = fitRatio(1, 4000, 3000); assert.ok(Math.abs(q.w * 4000 - q.h * 3000) < 1e-6);
  let t = { x: .1, y: .2, w: .3, h: .4 }; for (let i = 0; i < 4; i++) t = quarter(t);
  for (const [k, v] of Object.entries({ x: .1, y: .2, w: .3, h: .4 })) assert.ok(Math.abs(t[k] - v) < 1e-9);
});
