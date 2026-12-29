import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/studio/templates.js';
import * as S from '../js/studio/suggest.js';
const shapes = [[3024, 4032], [4032, 3024], [3000, 3000], [5000, 2000], [1080, 1920]];
const photos = (n, k = 0) => Array.from({ length: n }, (_, i) => { const [w, h] = shapes[(i * 7 + k) % shapes.length]; return { id: 'p' + i, w, h, createdAt: i }; });
const inside = s => { for (const c of s.cells) { assert.ok(c.x >= -1e-6 && c.y >= -1e-6 && c.x + c.w <= s.span + 1e-6 && c.y + c.h <= 1 + 1e-6, `${s.layout} cell outside`); } };
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const counts = id => Array.from({ length: 20 }, (_, i) => i + 1).filter(n => T.takes(id, n));

test('cells stay inside the canvas, and flat layouts never overlap, at every ratio', () => {
  for (const ratio of Object.keys(T.RATIOS)) for (const id of Object.keys(T.LAYOUTS)) for (const n of counts(id)) {
    const s = T.makeSection(id, photos(n), ratio); inside(s);
    assert.equal(s.cells.length, n, id); assert.equal(new Set(s.cells.map(c => c.photo)).size, n);
    const { w, h } = T.RATIOS[ratio], r = T.rects(s, w, h);
    for (const q of r) assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= w * s.span && q.y + q.h <= h && Number.isInteger(q.x + q.y + q.w + q.h), id);
    if (id !== 'polaroid') for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(!overlap(r[i], r[j]), `${id} ${n} ${ratio} overlap ${i},${j}`);
  }
});
test('tiles with no gutter cover every pixel edge to edge', () => {
  for (const id of Object.keys(T.LAYOUTS)) { if (T.LAYOUTS[id].free) continue; for (const n of counts(id)) {
    const s = T.makeSection(id, photos(n)); Object.assign(s.style, { gutter: 0, margin: 0 });
    assert.equal(T.rects(s, 1080, 1350).reduce((a, r) => a + r.w * r.h, 0), 1080 * 1350 * s.span, `${id} ${n}`);
  } }
});
test('every photo count from 1 to 60 gets valid suggestions with no photo lost', () => {
  for (let n = 1; n <= 60; n++) for (const k of [0, 1, 2]) {
    const p = photos(n, k), list = S.suggest(p); assert.ok(list.length, 'none for ' + n);
    for (const { id, doc, why } of list) {
      assert.ok(why && T.slideCount(doc) <= T.MAX_SLIDES); doc.sections.forEach(inside);
      if (id !== 'split') assert.equal(new Set(T.usedPhotos(doc)).size, n, `${id} lost photos at ${n}`);
    }
  }
});
test('mix honours the chosen slide count and uses each photo once', () => {
  for (let n = 1; n <= 60; n++) { const { min, max } = S.slideRange(n); for (let s = min; s <= max; s++) { const doc = { sections: S.mix(photos(n), s) }; assert.equal(T.slideCount(doc), s); assert.equal(T.usedPhotos(doc).length, n); } }
  assert.equal(S.spread(40, 2).reduce((a, b) => a + b), 40);
});
test('posts over 20 slides are refused', () => { assert.equal(S.compose('each', photos(21)), null); assert.equal(T.slideCount(S.compose('each', photos(20))), 20); });
test('seamless collage crosses each slide edge for 2 to 6 slides', () => {
  for (let s = 2; s <= 6; s++) { const c = T.collageCells(s); assert.equal(c.length, T.COLLAGE_COUNT[s]); for (let e = 1; e < s; e++) assert.ok(c.some(([x, , w]) => x < e && x + w > e), `edge ${e} of ${s}`); }
});
test('the crop never shows an empty edge and survives odd values', () => {
  for (const turn of [0, 1, 2, 3]) for (const cx of [0, .5, 1]) { const p = T.place({ turn, cx, cy: cx, zoom: 1.4, fit: 'cover' }, 4032, 3024, 500, 700); assert.ok(p.dx <= 1e-6 && p.dy <= 1e-6 && p.dx + p.dw >= 500 - 1e-6 && p.dy + p.dh >= 700 - 1e-6); }
});
test('suggestions follow the photos', () => {
  assert.equal(S.suggest([{ id: 'a', w: 6000, h: 2000 }])[0].id, 'pano');
  assert.ok(S.suggest(photos(30))[0].id === 'mix');
  assert.ok(!S.suggest(photos(3)).some(s => s.id === 'film'));
  const o = S.orderHelp(photos(9)); assert.equal(o.length, 9); assert.equal(new Set(o.map(x => x.photo.id)).size, 9); assert.ok(o.every(x => x.role && x.why));
  const f = photos(5); f[3].favorite = true; assert.equal(S.orderHelp(f)[0].photo.id, 'p3');
});

test('balance: one opener, an even middle, one quiet closer', () => {
  assert.deepEqual(S.spread(14, S.goodSlides(14)), [1, 3, 3, 3, 3, 1]);
  for (let n = 5; n <= 60; n++) { const { min, max } = S.slideRange(n); for (let s = min; s <= max; s++) {
    const c = S.spread(n, s); assert.equal(c.length, s); assert.equal(c.reduce((a, b) => a + b), n); assert.ok(c.every(v => v >= 1 && v <= 20), `${n} in ${s}`);
    if (s < 4) continue; const mid = c.slice(1, -1); assert.ok(Math.max(...mid) - Math.min(...mid) <= 1, `${n} in ${s}: ${c}`); if (Math.max(...mid) < 20) assert.ok(c[0] === 1 && c.at(-1) === 1);
  } }
});
const windowOf = (faces, ar, cell) => { const { cx, cy } = T.aim(faces, ar, cell), w = Math.min(1, cell / ar), h = Math.min(1, ar / cell); return { l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 }; };
test('crops keep whole heads, with room above', () => {
  for (const ar of [.56, .75, 1, 1.33, 1.78]) for (const cell of [.4, .62, .8, 1.2, 1.6]) for (const x of [.02, .3, .8]) for (const y of [.05, .3, .7]) {
    const f = { x, y, w: .12, h: .12 }, q = windowOf([f], ar, cell); assert.ok(q.l >= -1e-9 && q.r <= 1 + 1e-9 && q.t >= -1e-9 && q.b <= 1 + 1e-9);
    assert.ok(q.l <= f.x + 1e-9 && q.r >= f.x + f.w - 1e-9 && q.b >= f.y + f.h - 1e-9, 'face cut'); assert.ok(q.t <= Math.max(0, f.y - f.h * .5) + 1e-9, 'no headroom');
  }
  const two = [{ x: .1, y: .2, w: .1, h: .1 }, { x: .5, y: .2, w: .1, h: .1 }], q = windowOf(two, 1.5, 1.05); assert.ok(q.l <= .1 && q.r >= .6);
});
test('with no faces known, tall photos in wide cells lean up and others stay centred', () => { assert.ok(T.aim(null, .75, 1.6).cy < .4); assert.equal(T.aim(null, 1.5, .8).cx, .5); assert.equal(T.aim([], 1.5, 1.5).cy, .5); });
test('a crop the person set is never overridden and survives a new layout', () => {
  const ps = [{ id: 'a', w: 900, h: 1200, faces: [{ x: .4, y: .1, w: .1, h: .1 }] }, { id: 'b', w: 900, h: 1200 }], s = T.makeSection('rows2', ps), c = s.cells.find(x => x.photo === 'a');
  assert.ok(c.auto && c.cy < .4); Object.assign(c, { auto: false, cy: .8, turn: 1 }); T.aimSection(s, '4:5', id => ps.find(p => p.id === id)); assert.equal(c.cy, .8);
  const [n] = T.giveBack([T.makeSection('cols2', ps)], T.heldWork([s])), d = n.cells.find(x => x.photo === 'a'); assert.deepEqual([d.cy, d.turn, d.auto], [.8, 1, false]);
  assert.ok(!T.isAuto({ cx: .3, cy: .5, zoom: 1 }) && T.isAuto({ cx: .5, cy: .5, zoom: 1 }));
});
test('every layout is in the gallery with a count it can really make', () => {
  const ids = S.GALLERY.flatMap(g => g.ids); assert.deepEqual([...ids].sort(), Object.keys(S.POSTS).sort());
  for (const id of ids) { const { min, max, show } = S.SUITS[id]; for (const n of [min, show, max]) if (id !== 'story' || n <= 60) assert.ok(S.compose(id, photos(n)), `${id} ${n}`); assert.ok(S.suits(id)); }
});
test('taken time wins over added time', () => { const p = photos(4); p[0].takenAt = 99; assert.equal(S.orderHelp([p[1], p[0], p[2], p[3]]).at(-1).photo.id, 'p0'); });
