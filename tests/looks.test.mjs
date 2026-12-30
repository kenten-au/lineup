import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, CONTROLS, TABS, PAIRS, NEW_EDIT, analyse, balance, values, withValue, isPlain, sunFor, moveToCrop, portable, KEYS } from '../js/photos/looks.js';
const day = { low: .12, mid: .45, high: .85, top: .95, glow: [.9, .1] }, dark = { low: .02, mid: .1, high: .5, top: .9, glow: [.5, .1] };
const flat = (f, w = 16, h = 16) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const v = f(i % w, i / w | 0); d.set([v, v, v, 255], i * 4); } return analyse(d, w, h); };

test('looks and controls are complete', () => {
  assert.equal(new Set(LOOKS.map(l => l.id)).size, LOOKS.length);
  for (const l of LOOKS) { assert.ok(l.why && l.name); for (const k of Object.keys(l.set)) assert.ok(KEYS.includes(k), `${l.id}: ${k}`); if (l.pair) assert.ok(PAIRS.some(p => p.id === l.pair)); }
  for (const c of CONTROLS) assert.ok(TABS.some(([t]) => t === c.tab) && c.text, c.id);
});
test('a new edit changes nothing', () => { assert.ok(isPlain(NEW_EDIT)); assert.ok(KEYS.every(k => values(NEW_EDIT, dark)[k] === 0)); });
test('any look at strength 0 changes nothing', () => { for (const l of LOOKS) assert.ok(isPlain({ ...NEW_EDIT, look: l.id, strength: 0 }), l.id); });
test('a hand change survives a new strength', () => {
  let e = withValue({ ...NEW_EDIT, look: 'moody' }, day, 'around', 80); assert.equal(Math.round(values(e, day).around), 80);
  const kept = e.delta.around; e = { ...e, strength: 50 }; assert.equal(e.delta.around, kept); assert.ok(values(e, day).around < 80 && values(e, day).around > 40);
});
test('setting a control back to the look removes the change', () => { const e = withValue({ ...NEW_EDIT }, day, 'warmth', 30); assert.deepEqual(withValue(e, day, 'warmth', 0).delta, {}); });
test('values stay inside each control', () => { for (const l of LOOKS) { const v = values({ ...NEW_EDIT, look: l.id, strength: 150, delta: { exposure: 100, around: 100 } }, dark); for (const c of CONTROLS) assert.ok(v[c.id] >= c.min && v[c.id] <= c.max, `${l.id} ${c.id}`); } });
test('dark photos are lifted, bright ones are not blown out', () => { assert.ok(balance(dark).exposure > 0); assert.ok(balance({ ...day, mid: .8 }).exposure < 0); });
test('dark photos are darkened less by moody looks', () => { const e = { ...NEW_EDIT, look: 'moody' }; assert.ok(values(e, dark).around < values(e, day).around); assert.ok(values(e, dark).exposure > values(e, day).exposure); });
test('the light is found where the photo is brightest', () => { const a = flat((x, y) => x > 12 && y < 4 ? 250 : 40); assert.ok(a.glow[0] > .7 && a.glow[1] < .3); const s = sunFor(a, [.4, .7]); assert.ok(s[0] > .9 || s[1] < .1); });
test('the beam never starts on the subject', () => { const s = sunFor({ glow: [.5, .5] }, [.5, .5]); assert.ok(Math.hypot(s[0] - .5, s[1] - .5) > .3); });
test('points stay on the same thing after a crop', () => {
  const e = { ...NEW_EDIT, subject: [.75, .5], sun: [.5, .5] };
  assert.deepEqual(moveToCrop(e, null, { x: .5, y: 0, w: .5, h: 1 }, 400, 300).subject, [.5, .5]);
  const back = moveToCrop(moveToCrop(e, null, { x: .1, y: .1, w: .8, h: .8, angle: 7, rot: 1 }, 400, 300), { x: .1, y: .1, w: .8, h: .8, angle: 7, rot: 1 }, null, 400, 300);
  back.subject.forEach((v, i) => assert.ok(Math.abs(v - e.subject[i]) < 1e-9));
  const turned = moveToCrop(e, null, { rot: 1 }, 400, 300).subject; assert.ok(Math.abs(turned[0] - .5) < 1e-9 && Math.abs(turned[1] - .75) < 1e-9);
});
test('a copied look leaves places behind', () => { assert.deepEqual(Object.keys(portable({ ...NEW_EDIT, subject: [.1, .1] })).sort(), ['delta', 'look', 'pair', 'strength']); });
