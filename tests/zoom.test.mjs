import test from 'node:test';
import assert from 'node:assert/strict';
import { planZoom, createAutoZoom } from '../js/camera/zoom.js';
import { evaluate, findTarget } from '../js/camera/coach.js';
import { signFor } from '../js/camera/signs.js';
import { STYLES, styleById } from '../js/data/styles.js';
const portrait = styleById('portrait'), group = styleById('group'), food = styleById('food'), all = [.5, 1, 2, 5];
const face = (h, x = .5, y = .4) => ({ x: x - h / 2, y: y - h / 2, w: h, h, score: .9, eyes: [x, y - h * .1], turn: 0 });
const plan = (style, seen, zoom, o = {}) => planZoom({ target: findTarget({ faces: [], objects: [], ...seen }, style.coach), coach: style.coach, zoom, stops: all, base: style.zoom, ...o });
test('a good size is left alone', () => { for (const z of all) assert.deepEqual(plan(portrait, { faces: [face(.28)] }, z), { to: null, fits: true, centre: false }); });
test('far away: in. too close: out', () => {
  assert.equal(plan(portrait, { faces: [face(.1)] }, 1).to, 2); assert.equal(plan(portrait, { faces: [face(.12)] }, 2).to, 5);
  assert.equal(plan(portrait, { faces: [face(.62)] }, 2).to, 1); assert.equal(plan(portrait, { faces: [face(.62)] }, 1).to, null, 'never half zoom for one face');
  assert.equal(plan(food, { objects: [{ label: 'pizza', score: .8, x: .4, y: .4, w: .2, h: .2 }] }, 1).to, 2);
});
test('a group near the edges gets the wide lens', () => assert.equal(plan(group, { faces: [face(.12, .08), face(.12, .5), face(.12, .92)] }, 1).to, .5));
test('one lens: no further than 2x', () => { const o = { stops: [1, 2, 5] }; assert.equal(plan(portrait, { faces: [face(.05)] }, 1, o).to, 2); assert.equal(plan(portrait, { faces: [face(.1)] }, 2, o).to, null); });
test('a subject at the side comes to the middle first, with an arrow', () => {
  const faces = [face(.1, .2)], p = plan(portrait, { faces }, 1); assert.deepEqual(p, { to: null, fits: true, centre: true });
  const see = { faces, objects: [], light: { brightness: .5, subject: .5, clippedLight: 0 }, tilt: null, shake: 0, selfie: false, tap: null, vision: true, zoom: p }, m = evaluate(see, portrait);
  assert.equal(m.go, 'left'); const s = signFor(m, { target: findTarget(see, portrait.coach) }, portrait); assert.equal(s.type, 'arrow'); assert.ok(s.x < 0);
});
test('nobody has to walk while a zoom step can do it', () => {
  const see = { faces: [face(.1)], objects: [], light: { brightness: .5, subject: .5, clippedLight: 0 }, tilt: null, shake: 0, selfie: false, tap: null, vision: true };
  assert.equal(evaluate(see, portrait).id, 'closer'); assert.notEqual(evaluate({ ...see, zoom: plan(portrait, see, 1) }, portrait).kind, 'distance');
  const far = { ...see, faces: [face(.05)] }; assert.equal(evaluate({ ...far, zoom: plan(portrait, far, 5) }, portrait).id, 'closer', 'at the end of the zoom, walking is all that is left');
});
test('nothing to measure, nothing to zoom', () => { assert.equal(plan(portrait, {}, 1), null); assert.equal(plan(food, { tap: { x: .5, y: .5 } }, 1), null); });
test('every kind settles on one zoom and stays there, near or far', () => {
  for (const style of STYLES.filter(s => s.coach.size)) for (const start of all) for (let size = .02; size < 1.6; size *= 1.3) for (const x of [.5, .42]) {
    const auto = createAutoZoom(), t = style.coach.target; let zoom = start, moves = 0;
    for (let now = 0; now < 40000; now += 150) {
      const h = size * zoom, at = p => .5 + (p - .5) * zoom, cx = at(.5 + (x - .5) / 2), box = { x: Math.max(0, cx - h / 2), y: Math.max(0, .5 - h / 2) }; box.w = Math.min(1, cx + h / 2) - box.x; box.h = Math.min(1, .5 + h / 2) - box.y; if (box.w <= 0) break;
      const p = auto.update({ target: { box, size: box.h, x: cx, y: .5 }, coach: style.coach, zoom, stops: all, base: style.zoom }, now); if (p?.go) { zoom = p.go; moves++; if (now > 20000) assert.fail(`${style.id} keeps zooming: ${start} ${size} ${x}`); }
    }
    assert.ok(moves <= 3, `${style.id} ${t} ${start} ${size}: ${moves}`);
  }
});
test('it waits until it is sure', () => {
  const auto = createAutoZoom(), o = { target: findTarget({ faces: [face(.1)], objects: [] }, portrait.coach), coach: portrait.coach, zoom: 1, stops: all, base: 2 };
  assert.equal(auto.update(o, 0).go, null); assert.equal(auto.update(o, 400).go, null); assert.equal(auto.update(o, 700).go, 2); assert.equal(auto.update(o, 1500).go, null, 'then it rests');
});
