import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { kindOf, skyAbove, createGuess } from '../js/camera/guess.js'; import { styleById } from '../js/data/styles.js';
// What the detector really reported for each example photo (480 pixels, like the live picture).
const SEEN = JSON.parse(readFileSync(new URL('./data/seen.json', import.meta.url), 'utf8')), box = ([x, y, w, h]) => ({ x, y, w, h });
const see = k => ({ sky: SEEN[k].sky, faces: SEEN[k].faces.map(box), objects: SEEN[k].objects.map(([label, score, ...b]) => ({ label, score, ...box(b) })) }), is = (want, ...names) => names.forEach(n => assert.equal(kindOf(see(n)), want, n));
test('it recognises the example photos', () => {
  is('portrait', 'portrait', 'portrait-centre', 'portrait-frame', 'portrait-spiral', 'portrait-thirds'); is('group', 'group', 'group-centre', 'selfie-group'); is('full-body', 'full-body', 'full-body-centre');
  is('pet', 'pet-centre', 'pet-frame', 'pet-portrait', 'pet-thirds'); is('food', 'food', 'food-thirds', 'food-layers', 'drama-thirds', 'table'); is('drinks', 'food-triangle'); is('table', 'table-thirds', 'cooking-centre');
  is('landscape', 'landscape', 'landscape-layers', 'landscape-leading', 'landscape-phi', 'landscape-spiral', 'landscape-symmetry'); is('landmark', 'landmark-frame', 'landmark-layers', 'landmark-phi');
});
test('a face without a person around it is not a person, and unknown stays unknown', () => is(null, 'architecture', 'drama-centre', 'product', 'cooking', 'night', 'night-thirds', 'closeup', 'golden-spiral'));
test('a tap says which thing counts', () => {
  const s = { faces: [], objects: [{ label: 'dog', score: .8, x: .1, y: .4, w: .4, h: .5 }, { label: 'cup', score: .7, x: .7, y: .6, w: .15, h: .2 }] };
  assert.equal(kindOf(s), 'pet'); assert.equal(kindOf({ ...s, tap: { x: .77, y: .7 } }), 'drinks');
});
test('looking down at a desk is not a view, and neither is a bare wall', () => {
  assert.equal(kindOf({ sky: true, pitch: 0 }), 'landscape'); assert.equal(kindOf({ sky: true, pitch: -50 }), null);
  const wall = new Uint8ClampedArray(96 * 128 * 4).fill(210); assert.equal(skyAbove(wall, 96, 128), false);
  assert.equal(SEEN.product.sky, false, 'an item on a wooden table'); assert.equal(kindOf(see('product-thirds')), null, 'a recognised object rules out a view');
});
test('it needs a few looks, ignores a slip, and switches when the subject really changes', () => {
  const g = createGuess(), dog = see('pet-centre'), cake = see('food'), none = { faces: [], objects: [] }; let t = 0; const look = (s, n) => { let k; while (n--) k = g.update(s, t += 250); return k; };
  assert.equal(look(dog, 2), null); assert.equal(look(dog, 1), 'pet'); assert.equal(look(cake, 2), 'pet'); assert.equal(look(dog, 6), 'pet');
  assert.equal(look(cake, 6), 'food'); assert.equal(look(none, 5), 'food'); assert.equal(look(none, 14), null);
});
test('every answer is a kind the app has', () => { for (const k of Object.keys(SEEN)) { const id = kindOf(see(k)); assert.ok(id === null || styleById(id), `${k}: ${id}`); } });
