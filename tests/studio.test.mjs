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
