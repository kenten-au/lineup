import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { kindOf, sceneOf, createGuess } from '../js/camera/guess.js'; import { styleById } from '../js/data/styles.js';
// What the detector really reported for each example photo (480 pixels, like the live picture).
const SEEN = JSON.parse(readFileSync(new URL('./data/seen.json', import.meta.url), 'utf8')), box = ([x, y, w, h]) => ({ x, y, w, h });
const see = k => ({ scene: SEEN[k].scene, faces: SEEN[k].faces.map(box), objects: SEEN[k].objects.map(([label, score, ...b]) => ({ label, score, ...box(b) })) }), is = (want, ...names) => names.forEach(n => assert.equal(kindOf(see(n)), want, n));
test('it recognises the example photos', () => {
  is('portrait', 'portrait', 'portrait-centre', 'portrait-frame', 'portrait-spiral', 'portrait-thirds'); is('group', 'group', 'group-centre', 'selfie-group'); is('full-body', 'full-body', 'full-body-centre');
  is('pet', 'pet-centre', 'pet-frame', 'pet-portrait', 'pet-thirds'); is('food', 'food', 'food-thirds', 'food-layers', 'drama-thirds', 'table'); is('drinks', 'food-triangle'); is('table', 'table-thirds', 'cooking-centre');
  is('landscape', 'landscape', 'landscape-layers', 'landscape-leading', 'landscape-phi', 'landscape-spiral', 'landscape-symmetry'); is('architecture', 'architecture', 'architecture-leading', 'architecture-spiral'); is('night', 'night', 'night-symmetry', 'night-thirds'); is('closeup', 'closeup', 'closeup-phi', 'closeup-thirds'); is('landmark', 'landmark-frame', 'landmark-layers', 'landmark-phi');
});
test('a face without a person around it is not a person, and unknown stays unknown', () => is(null, 'drama-centre', 'product', 'cooking'));
test('a tap says which thing counts', () => {
  const s = { faces: [], objects: [{ label: 'dog', score: .8, x: .1, y: .4, w: .4, h: .5 }, { label: 'cup', score: .7, x: .7, y: .6, w: .15, h: .2 }] };
  assert.equal(kindOf(s), 'pet'); assert.equal(kindOf({ ...s, tap: { x: .77, y: .7 } }), 'drinks');
});
test('rooms, desks and daylight rule places out', () => {
  const place = (scene, more) => kindOf({ scene, ...more }), chair = { label: 'chair', score: .7, x: 0, y: 0, w: .3, h: .3 };
  assert.equal(place('landscape', { pitch: 0 }), 'landscape'); assert.equal(place('landscape', { pitch: -60 }), null); assert.equal(place('architecture', { objects: [chair] }), null); assert.equal(place('closeup', { pitch: -60 }), 'closeup');
  assert.equal(place('night', { bright: .3 }), 'night'); assert.equal(place('night', { bright: .7 }), null);
});
test('a small passer-by leaves it a building, a person in front makes it their picture', () => {
  const p = (h, w) => ({ label: 'person', score: .8, x: .4, y: .5, w, h }); assert.equal(kindOf({ scene: 'architecture', objects: [p(.15, .06)] }), 'architecture'); assert.equal(kindOf({ scene: 'architecture', objects: [p(.5, .2)] }), 'landmark');
});
test('a leaf that looks a bit like a bird is still a leaf', () => { const bird = s => [{ label: 'bird', score: s, x: .2, y: .2, w: .5, h: .5 }]; assert.equal(kindOf({ scene: 'closeup', objects: bird(.55) }), 'closeup'); assert.equal(kindOf({ scene: 'closeup', objects: bird(.8) }), 'pet'); });
test('a picture with no meaning is no scene', () => { assert.equal(sceneOf(null), null); assert.equal(sceneOf(new Float32Array(1024)), sceneOf(new Float32Array(1024))); assert.equal(sceneOf(new Float32Array(1024)), null); });
test('it needs a few looks, ignores a slip, and switches when the subject really changes', () => {
  const g = createGuess(), dog = see('pet-centre'), cake = see('food'), none = { faces: [], objects: [] }; let t = 0; const look = (s, n) => { let k; while (n--) k = g.update(s, t += 250); return k; };
  assert.equal(look(dog, 2), null); assert.equal(look(dog, 1), 'pet'); assert.equal(look(cake, 2), 'pet'); assert.equal(look(dog, 6), 'pet');
  assert.equal(look(cake, 6), 'food'); assert.equal(look(none, 5), 'food'); assert.equal(look(none, 14), null);
});
test('every answer is a kind the app has', () => { for (const k of Object.keys(SEEN)) { const id = kindOf(see(k)); assert.ok(id === null || styleById(id), `${k}: ${id}`); } });
