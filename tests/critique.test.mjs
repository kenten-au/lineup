import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../js/photos/critique.js';
import { inside, shrink, fitRatio, quarter, FULL } from '../js/photos/geometry.js';
import { exifDate } from '../js/photos/exif.js';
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
  assert.match(judge({ ...base, brightness: .08, contrast: .06 }, land).next[0], /didn't mean/);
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
test('good photos are not told off: dark backdrop, slanted shadow, cake found without its topping', () => {
  assert.deepEqual(judge({ ...base, brightness: .14, contrast: .15 }, styleById('closeup')).next, []);
  assert.deepEqual(judge({ ...base, tilt: -1.7, tiltConfidence: .9 }, styleById('architecture')).next, []);
  assert.deepEqual(judge(withBox('object', { x: .19, y: .33, w: .62, h: .23 }), styleById('food')).next, []);
  assert.ok(judge({ ...base, tilt: -1.7, tiltConfidence: .98 }, land).keys.includes('level'));
});
test('date taken comes from EXIF, in both byte orders, and damage is ignored', () => {
  const make = (date, le) => {
    const b = new DataView(new ArrayBuffer(100)), T = 12, u16 = (o, v) => b.setUint16(T + o, v, le), u32 = (o, v) => b.setUint32(T + o, v, le);
    b.setUint16(0, 0xFFD8); b.setUint16(2, 0xFFE1); b.setUint16(4, 74); b.setUint32(6, 0x45786966); b.setUint16(T, le ? 0x4949 : 0x4D4D); u16(2, 42); u32(4, 8);
    u16(8, 1); u16(10, 0x8769); u16(12, 4); u32(14, 1); u32(18, 26); u16(26, 1); u16(28, 0x9003); u16(30, 2); u32(32, 20); u32(36, 44);
    [...date].forEach((c, i) => b.setUint8(T + 44 + i, c.charCodeAt(0))); return b.buffer;
  };
  for (const le of [true, false]) assert.equal(exifDate(make('2019:07:04 09:30:00', le)), new Date(2019, 6, 4, 9, 30).getTime());
  assert.equal(exifDate(make('0000:00:00 00:00:00', true)), null); assert.equal(exifDate(make('2019:07:04 09:30:00', true).slice(0, 60)), null); assert.equal(exifDate(new ArrayBuffer(3)), null);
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
