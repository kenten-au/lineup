import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, createCoach, tiltFrom, isLevel, findTarget, flashAdvice, quarterOf } from '../js/camera/coach.js';
import { ANY, STYLES, styleById } from '../js/data/styles.js';

const light = (o = {}) => ({ brightness: .5, contrast: .2, clippedLight: 0, clippedDark: 0, sharpness: .5, subject: .5, ...o });
const face = (cx = .5, eyeY = 1 / 3, h = .3, o = {}) => ({ x: cx - h / 2, y: eyeY - h * .35, w: h, h, score: .9, eyes: [cx, eyeY], turn: 0, ...o });
const thing = (label, x, y, w, h) => ({ label, score: .8, x, y, w, h });
const upright = { roll: 0, pitch: 0, flat: false, flatX: 0, flatY: 90 };
const see = (o = {}) => ({ faces: [face()], objects: [], light: light(), tilt: upright, shake: 0, selfie: false, tap: null, vision: true, ...o });
const portrait = styleById('portrait'), body = styleById('full-body'), landmark = styleById('landmark'), group = styleById('group'), food = styleById('food'), night = styleById('night'), landscape = styleById('landscape'), closeup = styleById('closeup');

test('a centred, well lit portrait is good', () => assert.equal(evaluate(see(), portrait).text, 'Ready. Shoot now.'));

test('light comes first, then distance and placement', () => {
  const bad = { faces: [face(.9, .5, .1)], light: light({ subject: .1, brightness: .6 }), tilt: { ...upright, roll: 9 } };
  assert.equal(evaluate(see(bad), portrait).id, 'backlit');
  bad.light = light(); assert.equal(evaluate(see(bad), portrait).id, 'closer');
  bad.faces = [face(.8, .5, .3)]; assert.equal(evaluate(see(bad), portrait).id, 'side');
  bad.tilt = upright; assert.equal(evaluate(see(bad), portrait).kind, 'place');
});
test('dark face without a bright background', () => assert.equal(evaluate(see({ light: light({ subject: .12, brightness: .15 }) }), portrait).id, 'dark-face'));
test('distance', () => {
  assert.equal(evaluate(see({ faces: [face(.5, 1 / 3, .1)] }), portrait).text, 'Move closer');
  assert.match(evaluate(see({ faces: [face(.5, .4, .55)] }), portrait).text, /^Step back/);
  assert.equal(evaluate(see({ faces: [face(.5, 1 / 3, .1)], selfie: true }), portrait).text, 'Bring the phone closer');
});
test('moving the phone right shifts the subject left, so follow the subject', () => {
  assert.match(evaluate(see({ faces: [face(.8)] }), portrait).text, /phone right/);
  assert.match(evaluate(see({ faces: [face(.2)] }), portrait).text, /phone left/);
});
test('the selfie camera swaps left and right', () => {
  assert.match(evaluate(see({ faces: [face(.8)], selfie: true }), portrait).text, /phone left/);
  assert.match(evaluate(see({ faces: [face(.2)], selfie: true }), portrait).text, /phone right/);
});
test('eyes too low means lower the phone', () => {
  assert.match(evaluate(see({ faces: [face(.5, .55)] }), portrait).text, /^Lower the phone/);
  assert.match(evaluate(see({ faces: [face(.5, .19)] }), portrait).text, /^Raise the phone/);
});
test('centred is never wrong, except where a side is wanted', () => {
  for (const s of [portrait, body, group, food, closeup]) {
    const o = see({ faces: s === group ? [face(.35, .4, .15), face(.65, .4, .15)] : [face()], objects: [thing('person', .3, .12, .4, .75), thing('bowl', .2, .2, .6, .6)] });
    assert.equal(evaluate(o, s).ok, true, s.id + ': ' + evaluate(o, s).text);
  }
  const mid = see({ faces: [], objects: [thing('person', .35, .3, .3, .7)] });
  assert.equal(evaluate(mid, landmark).id, 'line');
  mid.objects = [thing('person', .18, .3, .3, .7)]; assert.equal(evaluate(mid, landmark).ok, true);
});
test('look room', () => {
  assert.equal(evaluate(see({ faces: [face(.65, 1 / 3, .3, { turn: .9 })] }), portrait).id, 'look');
  assert.match(evaluate(see({ faces: [face(.65, 1 / 3, .3, { turn: .9 })] }), portrait).text, /phone right/);
  assert.equal(evaluate(see({ faces: [face(.65, 1 / 3, .3, { turn: -.9 })] }), portrait).ok, true);
});
test('a face cut by the edge', () => {
  assert.match(evaluate(see({ faces: [{ ...face(), x: .75, w: .25, h: .2, eyes: [.9, .33] }] }), portrait).text, /phone right to fit/);
  assert.match(evaluate(see({ faces: [{ ...face(), x: 0, w: .25, h: .4 }] }), portrait).text, /^Step back to fit/);
});
test('full body keeps head and feet', () => assert.match(evaluate(see({ objects: [thing('person', .3, 0, .4, 1)] }), body).text, /head and feet/));
test('several faces: the tapped one, then the one being followed, then the largest', () => {
  const a = face(.25, .4, .22), b = face(.75, .4, .26);
  assert.equal(findTarget({ faces: [a, b] }, portrait.coach).box, b);
  assert.equal(findTarget({ faces: [a, b], tap: { x: .25, y: .4 } }, portrait.coach).box, a);
  assert.equal(findTarget({ faces: [a, b] }, portrait.coach, { x: .25, y: .43 }).box, a);
});
test('group: nobody at the edge', () => assert.equal(evaluate(see({ faces: [face(.1, .4, .15), face(.6, .4, .15)] }), group).id, 'edge'));
test('no target, or a tapped spot', () => {
  assert.equal(evaluate(see({ faces: [] }), portrait).id, 'find');
  assert.match(evaluate(see({ faces: [] }), closeup).text, /tap your subject/);
  assert.equal(evaluate(see({ faces: [], tap: { x: .5, y: .5 } }), closeup).ok, true);
  assert.match(evaluate(see({ faces: [], tap: { x: .9, y: .5 } }), closeup).text, /phone right/);
});
test('detection unavailable still coaches light', () => {
  assert.equal(evaluate(see({ faces: [], vision: false, light: light({ brightness: .02 }) }), styleById('food')).kind, 'light');
  assert.equal(evaluate(see({ faces: [], vision: false }), portrait).id, 'manual');
});
test('tilt works in portrait and both landscapes', () => {
  assert.ok(isLevel(tiltFrom(90, 0, 0)));
  assert.ok(isLevel(tiltFrom(0, -90, 90)));       // turned left
  assert.ok(isLevel(tiltFrom(0, 90, 270)));       // turned right
  assert.ok(Math.abs(tiltFrom(90, 0, 0).pitch) < 1e-6);
  assert.ok(Math.abs(tiltFrom(60, 0, 0).pitch + 30) < 1e-6);       // leaning back: the lens points down
  assert.ok(Math.abs(tiltFrom(60, 0, 0, true).pitch - 30) < 1e-6); // and the selfie lens points up
  const down = tiltFrom(0, 0, 0); assert.ok(down.flat && down.pitch < -89 && isLevel(down));
  assert.ok(tiltFrom(80, -30, 0).roll > 1);                        // right side up
  assert.equal(tiltFrom(null, null), null);
});
test('nobody is ever told to turn or tilt the phone: that is their choice', () => {
  for (const style of [ANY, ...STYLES]) for (const selfie of [false, true]) for (const screen of [0, 90, 270]) for (let beta = -180; beta < 180; beta += 30) for (let gamma = -90; gamma < 90; gamma += 30) for (const o of [{}, { faces: [] }, { faces: [], tap: { x: .5, y: .5 } }]) {
    const m = evaluate(see({ ...o, selfie, tilt: tiltFrom(beta, gamma, screen, selfie) }), style); if (style.coach.pitch === 'down') continue;
    assert.notEqual(m.kind, 'level', `${style.id} ${beta} ${gamma}`); assert.doesNotMatch(m.text, /turn the phone|tilt|upright|rotate|side of the phone/i);
    assert.deepEqual(m, evaluate(see({ ...o, selfie, tilt: null }), style), 'the way it is held changes nothing');
  }
});
test('a photo from straight above asks to hold it flat, and stops asking after a while', () => {
  const above = STYLES.find(s => s.coach.pitch === 'down'), at = b => evaluate(see({ tilt: tiltFrom(b, 0, 0) }), above);
  assert.equal(at(50).id, 'flat'); assert.equal(at(20).id, 'flat'); assert.equal(at(2).ok, true);
  const c = createCoach(above); let m; for (let t = 0; t < 10000; t += 130) m = c.update(see({ tilt: tiltFrom(50, 0, 0) }), t); assert.ok(m.ok);
});
test('held sideways with rotation lock on', () => {
  const q = (b, g, screen = 0, last = 0) => quarterOf(tiltFrom(b, g, screen), last);
  assert.equal(q(90, 0), 0); assert.equal(q(0, -89), 1); assert.equal(q(0, 89), 3); assert.equal(q(-90, 0), 2);
  assert.equal(q(0, -89, 90), 0); assert.equal(q(0, 89, 270), 0);                 // the page turned along: nothing special
  assert.equal(q(5, 0, 0, 1), 1); assert.equal(q(5, 0, 0, 0), 0);                 // pointing down keeps the last answer
});
test('night asks for stillness, never for more light', () => {
  assert.equal(evaluate(see({ faces: [], light: light({ brightness: .04 }), shake: 9 }), night).id, 'still');
  assert.match(evaluate(see({ faces: [], light: light({ brightness: .04 }), shake: .5 }), night).text, /stay still/);
});
test('hysteresis: stable over several looks, then held at least 1.2 s', () => {
  const c = createCoach(portrait); let now = 0; const step = o => c.update(see(o), now += 130);
  assert.equal(step({}), null); assert.equal(step({}), null); assert.equal(step({}).id, 'ok');
  const far = { faces: [face(.5, 1 / 3, .1)] };
  step(far); assert.equal(step(far).id, 'ok'); assert.equal(step(far).id, 'ok');   // not shown yet: hold
  for (let i = 0; i < 8; i++) step(far);
  assert.equal(c.current.id, 'closer');
  for (let i = 0; i < 20; i++) step(i % 2 ? far : {});                             // flicker keeps the message calm
  const seen = new Set(); for (let i = 0; i < 6; i++) seen.add(step(far).id); assert.deepEqual([...seen], ['closer']);
});
test('a shown message clears only once really fixed', () => {
  const low = y => see({ faces: [face(.5, y)] }), at = [...Array(40)].map((_, i) => 1 / 3 + i * .01), starts = at.find(y => evaluate(low(y), portrait).id === 'eyes'), stays = at.find(y => evaluate(low(y), portrait, 'eyes').id === 'eyes');
  assert.ok(starts && stays < starts, `${stays} ${starts}`);
});
test('light that cannot be fixed makes room for other help', () => {
  const c = createCoach(portrait), dim = { light: light({ subject: .1, brightness: .1 }), faces: [face(.5, 1 / 3, .1)] };
  let now = 0; for (let i = 0; i < 10; i++) c.update(see(dim), now += 130);
  assert.equal(c.current.kind, 'light');
  for (let i = 0; i < 70; i++) c.update(see(dim), now += 130);
  assert.equal(c.current.id, 'closer');
});
test('flash only for a close, dark subject', () => {
  const dark = light({ subject: .15, brightness: .15 }), t = f => findTarget({ faces: [f], objects: [] }, landmark.coach);
  assert.equal(flashAdvice(landmark, { light: dark, target: t(face(.5, .3, .2)) }).fire, true);
  assert.equal(flashAdvice(landmark, { light: dark, target: t(face(.5, .3, .04)) }).fire, false);
  assert.equal(flashAdvice(landmark, { light: light(), target: t(face(.5, .3, .2)) }).fire, false);
  assert.equal(flashAdvice(landscape, { light: dark }).fire, false);
});

test('nothing recognised: ask once, then let them shoot', () => {
  for (const style of [closeup, food, styleById('product'), styleById('pet'), portrait]) {
    const c = createCoach(style), none = { faces: [], objects: [] }; let now = 0; const ids = [];
    for (let i = 0; i < 300; i++) { const m = c.update(see(none), now += 130); if (m && ids.at(-1) !== m.id) ids.push(m.id); }
    assert.deepEqual(ids, ['find', 'ok'], style.id);
  }
});
test('a wide dish that fills the picture sideways is close enough', () => {
  assert.equal(evaluate(see({ faces: [], objects: [thing('cake', .2, .34, .62, .21)] }), food).ok, true);
  assert.equal(evaluate(see({ faces: [], objects: [thing('cake', .4, .4, .2, .15)] }), food).id, 'closer');
});

// ---------- The camera session, with a pretend camera ----------
async function pretendCamera(takePhoto) {
  let opened = 0; const tracks = [];
  const media = { async getUserMedia() { opened++; const t = Object.assign(new EventTarget(), { readyState: 'live', muted: false, stop() { t.readyState = 'ended'; }, getCapabilities: () => ({}), getSettings: () => ({}), applyConstraints: async () => {} }); tracks.push(t); return { getVideoTracks: () => [t], getTracks: () => [t] }; } };
  globalThis.window = globalThis; globalThis.matchMedia = () => ({ matches: false });
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: media }, configurable: true });
  globalThis.ImageCapture = class { getPhotoCapabilities() { return Promise.resolve({ imageWidth: { max: 4032 }, imageHeight: { max: 3024 }, fillLightMode: [] }); } takePhoto(o) { return takePhoto(o); } };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob: cb => cb(new Blob(['spare'], { type: 'image/jpeg' })) }) };
  delete globalThis.OffscreenCanvas;
  const { createSession } = await import('../js/camera/session.js');
  const session = createSession(Object.assign(new EventTarget(), { videoWidth: 3024, videoHeight: 4032, readyState: 4, play: async () => {} }));
  await session.open(); return { session, tracks, opened: () => opened };
}
test('the photo is passed on untouched, at the largest size', async () => {
  const real = new Blob(['real']); let asked; const { session } = await pretendCamera(async o => { asked = o; return real; });
  const shot = await session.capture(); assert.equal(shot.blob, real); assert.equal(shot.method, 'photo'); assert.deepEqual([asked.imageWidth, asked.imageHeight], [4032, 3024]);
});
test('leaving during a photo waits for it, then switches the camera off', async () => {
  let finish; const real = new Blob(['real']), { session, tracks } = await pretendCamera(() => new Promise(r => { finish = r; }));
  const taking = session.capture(); await new Promise(r => setTimeout(r, 20));
  session.close(); assert.equal(tracks[0].readyState, 'live');
  finish(real); assert.equal((await taking).blob, real); await new Promise(r => setTimeout(r)); assert.equal(tracks[0].readyState, 'ended');
});
test('a failed photo after leaving keeps the spare and never reopens the camera', async () => {
  let fail; const { session, tracks, opened } = await pretendCamera(() => new Promise((_, no) => { fail = no; }));
  const taking = session.capture(); await new Promise(r => setTimeout(r, 20)); session.close(); fail(new Error('no'));
  const shot = await taking; assert.equal(shot.method, 'frame'); assert.equal(await shot.blob.text(), 'spare');
  await new Promise(r => setTimeout(r)); assert.equal(opened(), 1); assert.equal(tracks[0].readyState, 'ended');
});
