import test from 'node:test';
import assert from 'node:assert/strict';
import { peopleFrom, mainPeople, wholePerson } from '../js/photos/people.js';

const face = (x, y, h, score = .9) => ({ x, y, w: h * .8, h, score }), body = (x, y, w, h, score = .8) => ({ label: 'person', x, y, w, h, score });
const covers = (b, [x, y]) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;

test('a person is outlined from the hair to the chest, not at one spot', () => {
  const f = face(.4, .2, .1), b = body(.3, .12, .3, .8), [p] = peopleFrom({ faces: [f], objects: [b] });
  assert.equal(p.line.length, 3); assert.ok(p.line[0][1] < f.y + .01 && p.line[2][1] > f.y + f.h); assert.ok(p.line.every(q => covers(b, q))); assert.ok(p.deeper[1] > p.line[2][1]);
});
test('a tap on the trousers or the shirt finds the person, a tap beside them does not', () => {
  const people = peopleFrom({ faces: [face(.45, .12, .07, .69)], objects: [body(.38, .1, .22, .85)] });
  assert.deepEqual(wholePerson(people, [.49, .7]), { person: people[0], sure: false }); assert.equal(wholePerson(people, [.48, .15]).sure, true); assert.equal(wholePerson(people, [.9, .5]), null);
});
test('someone seen from behind counts, and nobody counts twice', () => {
  const people = peopleFrom({ faces: [face(.7, .3, .12)], objects: [body(.6, .2, .3, .8), body(.05, .2, .3, .8)] });
  assert.equal(people.length, 2); assert.equal(people.filter(p => !p.head).length, 1);
});
test('strangers in the background stay background', () => {
  const people = peopleFrom({ faces: [face(.4, .2, .2), face(.1, .4, .03), face(.65, .22, .17)], objects: [] }); assert.equal(people.length, 3); assert.equal(mainPeople(people).length, 2); assert.deepEqual(mainPeople([]), []);
});
test('points never leave the photo or the body', () => {
  const [low] = peopleFrom({ faces: [face(.3, .7, .28)], objects: [] }); assert.ok(low.line.length === 2 && low.line.flat().every(v => v > 0 && v < 1));
  const [cut] = peopleFrom({ faces: [face(.4, .3, .2)], objects: [body(.3, .1, .4, .52)] }); assert.equal(cut.line.length, 2, 'the chest is hidden behind something'); assert.equal(cut.deeper, null);
});
test('the middle of someone lying down may be grass, so there the tap decides', () => { assert.equal(peopleFrom({ objects: [body(.1, .5, .8, .3)] }).length, 0); });
