import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, findTarget } from '../js/camera/coach.js';
import { signFor, lensFor, autoLight, zoomStops } from '../js/camera/signs.js';
import { ANY, STYLES, styleById } from '../js/data/styles.js';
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
test('ready says so, and no sign ever turns or tilts the phone', () => {
  assert.deepEqual(look({}, portrait), { type: 'ok', word: 'Ready' });
  const above = STYLES.find(s => s.coach.pitch === 'down'); assert.deepEqual(look({ tilt: { ...upright, pitch: -40 } }, above), { type: 'badge', icon: 'smartphone', word: 'Hold it flat' });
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
  for (const style of STYLES) for (const o of lots) for (const selfie of [false, true]) { const s = look({ ...o, selfie }, style); if (s?.icon) assert.ok(ICONS[s.icon], s.icon); if (['badge', 'size'].includes(s?.type)) assert.ok(s.word && s.word.split(' ').length <= 5, `${style.id}: ${s.word}`); }
  assert.equal(look({}, landscape).type, 'ok'); assert.equal(look({ faces: [face(.4)] }, group).type, 'badge'); assert.ok(look({ objects: [thing('person', .35, .3, .3, .7)], faces: [] }, landmark).type === 'arrow');
});
test('every kind of picture gets its own light', () => {
  const settle = (raw, id, own = false) => { raw = light({ subject: null, thing: null, ...raw }); let ev = 0; const seen = new Set(); for (let i = 0; i < 60; i++) { const k = 2 ** (ev / 2.2) * (1 + (i % 2 ? .005 : -.005)), at = v => v === null ? null : Math.min(1, v * k); ev = autoLight(ev, { ...raw, brightness: at(raw.brightness), subject: at(raw.subject), thing: at(raw.thing) }, id === 'any' ? ANY : styleById(id), own); if (i > 30) seen.add(ev); } assert.equal(seen.size, 1, `${id} flickers`); return ev; };
  const near = (v, a, b, why) => assert.ok(v >= a && v <= b, `${why}: ${v} is not between ${a} and ${b}`);
  for (const s of STYLES) {   // far too bright always comes down, by half a stop at most. Good light is left alone
    near(settle({ brightness: .8, subject: ['face', 'person', 'people'].includes(s.coach.target) ? .8 : null, thing: ['object', 'pet'].includes(s.coach.target) ? .8 : null }, s.id), -.5, -.2, s.id);
    near(settle({ brightness: .8 }, s.id), -.5, -.2, s.id + ' without a subject');
    assert.equal(settle({ brightness: Math.min(.4, s.coach.top || .4), subject: ['face', 'person', 'people'].includes(s.coach.target) ? .4 : null, thing: ['object', 'pet'].includes(s.coach.target) ? .4 : null }, s.id), 0, s.id);
  }
  near(settle({ brightness: .42 }, 'night'), -.4, -.3, 'a phone turns night into day'); near(settle({ brightness: .42, clippedLight: .08 }, 'night'), -.3, -.2, 'lamps would turn gray');
  for (const id of ['night', 'drama', 'drinks']) assert.equal(settle({ brightness: .06 }, id), 0, id + ' may be dark');
  for (const id of ['landscape', 'architecture', 'street', 'table', 'cooking']) { near(settle({ brightness: .1, contrast: .07 }, id), .2, .3, id + ' in the dark'); assert.equal(settle({ brightness: .1, contrast: .16 }, id), 0, id + ' with lit windows is an evening'); }
  near(settle({ brightness: .36, clippedLight: .25 }, 'landscape'), .2, .3, 'dark land under a white sky'); assert.equal(settle({ brightness: .1, contrast: .07 }, 'any'), 0, 'nothing is known yet');
  near(settle({ brightness: .4, subject: .7 }, 'dinner'), -.5, -.3, 'a bright face at the table'); near(settle({ brightness: .4, subject: .14 }, 'dinner'), .2, .3, 'a dark face at the table'); near(settle({ brightness: .4, subject: .7 }, 'full-body'), -.5, -.3, 'their face, not their clothes');
  assert.equal(settle({ brightness: .8, thing: .4 }, 'drinks'), 0, 'the glass decides, not the table');
});
test('the subject decides the brightness, a little darker than a phone would', () => {
  const food = styleById('food'), settle = (raw, style = portrait, own = false, ev = 0) => { raw = { thing: null, ...raw }; for (let i = 0; i < 40; i++) { const k = 2 ** (ev / 2.2), at = v => v === null ? null : Math.min(1, v * k); ev = autoLight(ev, { ...raw, brightness: at(raw.brightness), subject: at(raw.subject), thing: at(raw.thing) }, style, own); } return ev; };
  const near = (v, a, b) => assert.ok(v >= a && v <= b, `${v} is not between ${a} and ${b}`);
  assert.equal(settle(light({ subject: .42, brightness: .45 })), 0); assert.equal(settle(light({ subject: .3, brightness: .4 })), 0);   // good light and darker skin stay as they are
  near(settle(light({ subject: .66, brightness: .5 })), -.5, -.3); near(settle(light({ subject: .95, brightness: .9 })), -.5, -.3);
  near(settle(light({ subject: .15, brightness: .2 })), .3, .4); near(settle(light({ subject: .15, brightness: .6, clippedLight: .3 })), .2, .3);   // a white sky doesn't get worse
  near(settle(light({ subject: null, thing: .75, brightness: .4 }), food), -.5, -.3); assert.equal(settle(light({ subject: null, thing: .4, brightness: .5 }), food), 0);
  near(settle(light({ subject: null, thing: .12, brightness: .5 }), food), .2, .3); assert.equal(settle(light({ subject: null, thing: .12, brightness: .15 }), food), 0);   // dark food in a dark room is a mood
  near(settle(light({ subject: null, brightness: .8 }), landscape), -.3, -.2); assert.equal(settle(light({ subject: null, brightness: .1 }), food), 0);   // food that isn't found yet never makes it brighter
  assert.equal(settle(light({ subject: null, brightness: .8, clippedLight: .3 }), landscape), 0); near(settle(light({ subject: .75, brightness: .7, clippedLight: .3 })), -.5, -.3);   // a burnt-out sky would only turn gray, but a face still comes first
  assert.equal(settle(light({ subject: null, brightness: .05 }), styleById('night')), 0);
  near(settle(light({ subject: null, clippedLight: .2 }), styleById('drama'), false), -.3, -.2); assert.ok(settle(light({ clippedLight: .2 }), styleById('drama'), true) <= -.8);
  assert.equal(settle(light({ subject: .42, brightness: .45 }), portrait, false, .7), 0);
  for (const s of [.15, .19, .215, .55, .58, .6, .62, .7]) { const seen = new Set(); let ev = 0; for (let i = 0; i < 80; i++) { const k = 2 ** (ev / 2.2), n = 1 + (i % 2 ? .01 : -.01); ev = autoLight(ev, light({ subject: s * k * n, brightness: .4 * k }), portrait); if (i > 30) seen.add(ev); } assert.equal(seen.size, 1, 'flickers at ' + s); }
});
