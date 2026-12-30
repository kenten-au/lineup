import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, findTarget } from '../js/camera/coach.js';
import { signFor, lensFor, autoLight, zoomStops } from '../js/camera/signs.js';
import { STYLES, styleById } from '../js/data/styles.js';
import { ICONS } from '../js/icons.js';

const light = (o = {}) => ({ brightness: .5, contrast: .2, clippedLight: 0, clippedDark: 0, sharpness: .5, subject: .5, ...o });
const face = (cx = .5, eyeY = 1 / 3, h = .3, o = {}) => ({ x: cx - h / 2, y: eyeY - h * .35, w: h, h, score: .9, eyes: [cx, eyeY], turn: 0, ...o });
const thing = (label, x, y, w, h) => ({ label, score: .8, x, y, w, h });
const upright = { roll: 0, pitch: 0, flat: false, flatX: 0, flatY: 90 }, stops = [.5, 1, 2, 5];
const see = (o = {}) => ({ faces: [face()], objects: [], light: light(), tilt: upright, shake: 0, selfie: false, tap: null, vision: true, ...o });
const look = (o, style, extra = {}) => { const s = see(o); return signFor(evaluate(s, style), { target: findTarget(s, style.coach), tilt: s.tilt, selfie: s.selfie, zoom: style.zoom, stops, base: style.zoom, stuck: 0, ...extra }, style); };
const portrait = styleById('portrait'), body = styleById('full-body'), group = styleById('group'), landmark = styleById('landmark'), landscape = styleById('landscape');

test('arrows point where the phone goes', () => {
  const at = (cx, eye, o) => { const s = look({ faces: [face(cx, eye)], ...o }, portrait); assert.equal(s.type, 'arrow'); return [Math.sign(s.x), Math.sign(s.y)]; };
  assert.deepEqual(at(.8), [1, 0]); assert.deepEqual(at(.2), [-1, 0]);
  assert.deepEqual(at(.5, .55), [0, 1]); assert.deepEqual(at(.5, .19), [0, -1]);
  assert.deepEqual(at(.8, .55), [1, 1]);                                               // both at once: one slanted arrow
  assert.deepEqual(at(.8, 1 / 3, { selfie: true }), [-1, 0]);
});
test('the arrow says the same as the sentence, in every style', () => {
  let arrows = 0;
  for (const style of STYLES) for (const selfie of [false, true]) for (const cx of [.1, .2, .35, .5, .65, .8, .9]) for (const y of [.2, .35, .5, .7]) for (const label of ['person', 'dog', 'bowl']) {
    const s = see({ selfie, faces: [face(cx, y, .2), face(Math.min(.9, cx + .1), y, .2)], objects: [thing(label, cx - .2, y - .2, .4, .6)] }), m = evaluate(s, style), sign = signFor(m, { target: findTarget(s, style.coach), selfie }, style);
    if (!m.ok) assert.ok(sign, `${style.id}: "${m.text}" has no sign`);
    if (sign?.type !== 'arrow') continue;
    arrows++; const said = m.text.match(/phone (right|left)/)?.[1] || (/^Raise/.test(m.text) ? 'up' : 'down');
    assert.ok({ right: sign.x > 0, left: sign.x < 0, up: sign.y < 0, down: sign.y > 0 }[said], `${style.id}: ${m.text} ${JSON.stringify(sign)}`);
  }
  assert.ok(arrows > 100);
});
test('the arrow shrinks on the way, then says stop', () => {
  const m = evaluate(see({ faces: [face(.9)] }), portrait), at = cx => signFor(m, { target: findTarget({ faces: [face(cx)] }, portrait.coach) }, portrait);
  const m2 = { ...m, id: 'side', go: 'right', want: { x: .5 } }, go = cx => signFor(m2, { target: findTarget({ faces: [face(cx)] }, portrait.coach) }, portrait);
  assert.ok(at(.9)); assert.ok(go(.9).x > go(.8).x && go(.8).x > 0); assert.equal(go(.68).type, 'there'); assert.ok(go(.1).x < 0);
});
test('turning follows the phone at once, so nobody overshoots', () => {
  const m = evaluate(see({ tilt: { ...upright, roll: 9 } }), portrait), at = roll => signFor(m, { tilt: { ...upright, roll } }, portrait);
  assert.deepEqual(at(9), { type: 'turn', cw: true }); assert.equal(at(.5).type, 'there'); assert.deepEqual(at(-4), { type: 'turn', cw: false });
});
test('distance shows how big the subject should be', () => {
  const far = look({ faces: [face(.5, 1 / 3, .1)] }, portrait), near = look({ faces: [face(.5, .45, .6)] }, portrait);
  assert.equal(far.word, 'Closer'); assert.ok(far.scale > 1 && far.box); assert.equal(near.word, 'Step back'); assert.ok(near.scale < 1);
  assert.equal(look({ faces: [face(.5, 1 / 3, .1)], selfie: true }, portrait).word, 'Phone closer');
});
test('lens: back to the right one first, another only when walking has not helped', () => {
  const g = { stops, base: 1, target: 'people' };
  assert.deepEqual(lensFor('back', { ...g, zoom: 2 }), { to: 1, now: true });
  assert.equal(lensFor('back', { ...g, zoom: 1 }), null);
  assert.deepEqual(lensFor('back', { ...g, zoom: 1, stuck: 5000 }), { to: .5, now: false });
  assert.equal(lensFor('back', { ...g, zoom: 1, stuck: 5000, target: 'face' }), null);     // half zoom bends faces
  assert.deepEqual(lensFor('closer', { stops, base: 2, zoom: 1 }), { to: 2, now: true });
  assert.deepEqual(lensFor('closer', { stops, base: 1, zoom: 1, stuck: 5000 }), { to: 2, now: false });
  assert.equal(lensFor('closer', { stops, base: 1, zoom: 1, stuck: 5000, selfie: true }), null);
  assert.equal(lensFor('back', { stops: [], base: 1, zoom: 1, stuck: 5000 }), null);
  assert.deepEqual(zoomStops({ min: 1, max: 3 }), [1, 2]);
});
test('every sign has a real picture and at most a few words', () => {
  const lots = [{ faces: [], objects: [] }, { light: light({ subject: .1, brightness: .6 }) }, { light: light({ subject: .1, brightness: .1 }) }, { light: light({ brightness: .02, subject: null }) }, { light: light({ clippedLight: .5 }) }, { shake: 20 }, { tilt: { roll: 0, pitch: -80, flat: true, flatX: 0, flatY: 10 } }, { tilt: { ...upright, pitch: 40 } }];
  for (const style of STYLES) for (const o of lots) for (const selfie of [false, true]) { const s = look({ ...o, selfie }, style); if (s?.icon) assert.ok(ICONS[s.icon], s.icon); if (['badge', 'size', 'tilt'].includes(s?.type)) assert.ok(s.word && s.word.split(' ').length <= 5, `${style.id}: ${s.word}`); }
  assert.equal(look({ tilt: { ...upright, pitch: -40 } }, body).word, 'Tilt up');
  assert.equal(look({}, landscape).type, 'ok'); assert.equal(look({ faces: [face(.4)] }, group).type, 'badge'); assert.ok(look({ objects: [thing('person', .35, .3, .3, .7)], faces: [] }, landmark).type === 'arrow');
});
test('brightness helps a face in the dark a little, and otherwise leaves the picture alone', () => {
  const settle = (raw, style = portrait, own = false, ev = 0) => { for (let i = 0; i < 40; i++) { const k = 2 ** (ev / 2.2); ev = autoLight(ev, { ...raw, brightness: Math.min(1, raw.brightness * k), subject: raw.subject === null ? null : Math.min(1, raw.subject * k) }, style, own); } return ev; };
  assert.equal(settle(light()), 0);
  assert.equal(settle(light({ subject: .3, brightness: .4 })), 0);                        // darker skin in good light stays as it is
  const dark = settle(light({ subject: .15, brightness: .2 })); assert.ok(dark >= .5 && dark <= .7, dark);
  assert.ok(settle(light({ subject: .15, brightness: .6, clippedLight: .3 })) <= .4);     // a white sky doesn't get worse
  assert.equal(settle(light({ subject: null, brightness: .05 }), styleById('night')), 0);
  assert.equal(settle(light({ clippedLight: .2 }), styleById('drama'), false), 0); assert.ok(settle(light({ clippedLight: .2 }), styleById('drama'), true) <= -.9);
  assert.equal(settle(light(), portrait, false, .7), 0);
  const seen = new Set(); let ev = 0; for (let i = 0; i < 60; i++) { const k = 2 ** (ev / 2.2); ev = autoLight(ev, light({ subject: .19 * k, brightness: .3 * k }), portrait); if (i > 20) seen.add(ev); } assert.equal(seen.size, 1);   // never flickers
});
