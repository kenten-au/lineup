// Layout data and geometry. Pure: no DOM, so it runs in node tests.
// A post is a list of sections. A section covers `span` slides; its cells use slide widths for x and w,
// and fractions of the slide height for y and h, so one photo can run across a slide edge.
export const RATIOS = {
  '4:5': { w: 1080, h: 1350, name: 'Portrait 4:5', note: 'Fills most of the phone screen. The safe choice.' },
  '3:4': { w: 1080, h: 1440, name: 'Tall 3:4', note: 'Fills your profile grid exactly, with nothing cut off.' },
  '1:1': { w: 1080, h: 1080, name: 'Square 1:1', note: 'Even and calm. The profile grid trims the sides.' },
  '1.91:1': { w: 1080, h: 566, name: 'Wide 1.91:1', note: 'For wide photos. Looks small in the feed.' },
  '9:16': { w: 1080, h: 1920, name: 'Story 9:16', note: 'Full screen, for stories.' },
};
export const MAX_SLIDES = 20, MAX_PHOTOS = 60;
const EPS = 1e-6;
let seq = 0;
export const uid = () => 'c' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
export const ratioOf = p => (p.w || 1) / (p.h || 1);
export const orientation = p => { const a = ratioOf(p); return a > 1.12 ? 'wide' : a < 0.9 ? 'tall' : 'square'; };
/** Share of the photo hidden when it fills a cell of this shape. 0 = nothing cropped. */
export const cropLoss = (photoAR, cellAR) => 1 - Math.min(photoAR / cellAR, cellAR / photoAR);

const grid = (cols, rows) => Array.from({ length: cols * rows }, (_, i) => [(i % cols) / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows]);
const T = 1 / 3;
const COLLAGE2 = [[.06, .06, .62, .55], [.74, .14, .52, .40], [.06, .65, .40, .29], [.52, .65, .42, .29], [1.32, .06, .62, .55], [1.06, .65, .40, .29], [1.52, .65, .42, .29]];
const COLLAGE3 = [[.06, .06, .62, .55], [.74, .14, .52, .40], [.06, .65, .40, .29], [.52, .65, .42, .29], [1.06, .65, .48, .29], [1.32, .06, .62, .55], [1.60, .65, .80, .29], [2.06, .06, .88, .55], [2.46, .65, .48, .29]];
/** Seamless collage for 2 to 6 slides: blocks joined by one long photo over the edge between them. */
export function collageCells(slides) {
  const plan = { 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3] }[slides];
  const out = []; let at = 0;
  plan.forEach((size, b) => {
    const block = (size === 2 ? COLLAGE2 : COLLAGE3).map(c => [...c]);
    if (b < plan.length - 1) { const last = block[block.length - 1]; last[2] = size + .46 - last[0]; }
    block.forEach((c, i) => { if (b > 0 && i === 2) return; out.push([c[0] + at, c[1], c[2], c[3]]); });
    at += size;
  });
  return out.map(c => c.map(v => +v.toFixed(4)));
}
export const COLLAGE_COUNT = { 2: 7, 3: 9, 4: 13, 5: 15, 6: 17 };
const POLAROIDS = {
  3: [[.07, .05, .50, .46, -5], [.44, .26, .49, .45, 4], [.10, .51, .50, .46, -2]],
  4: [[.05, .05, .47, .43, -5], [.49, .09, .46, .42, 4], [.06, .50, .46, .42, 3], [.48, .53, .47, .43, -4]],
  5: [[.04, .04, .45, .41, -6], [.51, .05, .45, .41, 4], [.05, .54, .45, .41, 4], [.51, .55, .44, .40, -5], [.275, .285, .47, .43, 1.5]],
};
/** Rows (or columns) sized from the photos' own shapes, so very little is cropped. Works for 1 to 20 photos. */
export function justify(ars, R) {
  const solve = (a, H) => {
    let best = null; const n = a.length, sum = [0]; a.forEach((v, i) => sum.push(sum[i] + v));
    for (let r = 1; r <= Math.min(n, 7); r++) {
      const goal = H / r, cost = Array.from({ length: r + 1 }, () => Array(n + 1).fill(Infinity)), from = cost.map(x => x.slice()); cost[0][0] = 0;
      for (let k = 1; k <= r; k++) for (let j = k; j <= n; j++) for (let i = k - 1; i < j; i++) {
        const c = cost[k - 1][i] + Math.log(1 / (sum[j] - sum[i]) / goal) ** 2; if (c < cost[k][j]) { cost[k][j] = c; from[k][j] = i; }
      }
      const cuts = [n]; for (let k = r, j = n; k > 0; k--) { j = from[k][j]; cuts.unshift(j); }
      const hs = cuts.slice(1).map((e, k) => 1 / (sum[e] - sum[cuts[k]])), total = hs.reduce((x, y) => x + y, 0), cells = []; let y = 0, small = 1;
      hs.forEach((hh, k) => { const fh = hh / total; let x = 0; for (let i = cuts[k]; i < cuts[k + 1]; i++) { const w = a[i] * hh; cells.push([x, y, w, fh]); small = Math.min(small, w, fh * H); x += w; } y += fh; });
      const loss = 1 - Math.min(total / H, H / total), score = loss + Math.max(0, .5 / Math.sqrt(n) - small) * 2;
      if (!best || score < best.score) best = { score, cells };
    }
    return best;
  };
  const rows = solve(ars, R), cols = solve(ars.map(a => 1 / a), 1 / R);
  return cols.score < rows.score - .02 ? cols.cells.map(([x, y, w, hh]) => [y, x, hh, w]) : rows.cells;
}
const st = (gutter = 0, margin = 0, bg = 'white', radius = 0) => ({ gutter, margin, radius, bg: { type: bg } });

/** Every single layout. `n` is the photo counts it takes; `cells(n, ars, R)` returns [x,y,w,h,rotation]. */
export const LAYOUTS = {
  single: { name: 'Full photo', n: [1], cells: () => [[0, 0, 1, 1]], style: st() },
  matte: { name: 'Matte', n: [1], cells: () => [[0, 0, 1, 1]], style: st(0, .08), fit: 'contain' },
  rows: { name: 'Natural fit', n: [2, 20], cells: (n, ars, R) => justify(ars, R), style: st(.012, .0) },
  cols2: { name: '2 columns', n: [2], cells: () => grid(2, 1), style: st(.012) },
  rows2: { name: '2 rows', n: [2], cells: () => grid(1, 2), style: st(.012) },
  rows3: { name: '3 rows', n: [3], cells: () => grid(1, 3), style: st(.012) },
  cols3: { name: '3 columns', n: [3], cells: () => grid(3, 1), style: st(.012) },
  left1: { name: '1 tall, 2 small', n: [3], cells: () => [[0, 0, .6, 1], [.6, 0, .4, .5], [.6, .5, .4, .5]], style: st(.012) },
  top1: { name: '1 wide, 2 small', n: [3], cells: () => [[0, 0, 1, .6], [0, .6, .5, .4], [.5, .6, .5, .4]], style: st(.012) },
  grid4: { name: '2 by 2', n: [4], cells: () => grid(2, 2), style: st(.012) },
  magazine: { name: 'Magazine', n: [4], cells: () => [[0, 0, 1, .66], [0, .66, T, .34], [T, .66, T, .34], [2 * T, .66, T, .34]], style: st(.012) },
  tall3: { name: '1 tall, 3 small', n: [4], cells: () => [[0, 0, .66, 1], [.66, 0, .34, T], [.66, T, .34, T], [.66, 2 * T, .34, T]], style: st(.012) },
  two3: { name: '2 over 3', n: [5], cells: () => [[0, 0, .5, .58], [.5, 0, .5, .58], [0, .58, T, .42], [T, .58, T, .42], [2 * T, .58, T, .42]], style: st(.012) },
  center5: { name: 'Pinwheel', n: [5], cells: () => [[0, 0, .62, .38], [.62, 0, .38, .62], [.38, .62, .62, .38], [0, .38, .38, .62], [.38, .38, .24, .24]], style: st(.014) },
  strip: { name: 'Big, then a strip', n: [5, 6], cells: n => [[0, 0, 1, .79], ...Array.from({ length: n - 1 }, (_, i) => [i / (n - 1), .79, 1 / (n - 1), .21])], style: st(.016, .05) },
  grid6: { name: '2 by 3', n: [6], cells: () => grid(2, 3), style: st(.012) },
  grid6w: { name: '3 by 2', n: [6], cells: () => grid(3, 2), style: st(.012) },
  contact9: { name: 'Contact sheet 3 by 3', n: [9], cells: () => grid(3, 3), style: st(.014, .03, 'black') },
  contact20: { name: 'Contact sheet 4 by 5', n: [20], cells: () => grid(4, 5), style: st(.012, .03, 'black') },
  marked: { name: 'Marked contact sheet', n: [12], free: true, deco: 'marked', cells: () => Array.from({ length: 12 }, (_, i) => [.05 + (i % 3) * .305, .052 + Math.floor(i / 3) * .234, .29, .19]), style: st(0, 0, 'black') },
  stack3: { name: 'Landscape stack', n: [3], cells: () => grid(1, 3), style: st(.02, .05) },
  polaroid: { name: 'Polaroid scrapbook', n: [3, 5], free: true, card: true, cells: n => POLAROIDS[n], style: { ...st(), bg: { type: 'color', color: '#CFD8DC' } } },
  film: { name: 'Film strip', n: [4, 16], free: true, deco: 'film', span: n => Math.max(2, Math.round(n * .6)), cells: n => { const s = Math.max(2, Math.round(n * .6)), w = s / n; return Array.from({ length: n }, (_, i) => [i * w + .014, .19, w - .028, .62]); }, style: st(0, 0, 'black') },
  collage: { name: 'Seamless collage', n: Object.values(COLLAGE_COUNT), exact: true, free: true, span: n => +Object.keys(COLLAGE_COUNT).find(k => COLLAGE_COUNT[k] === n), cells: n => collageCells(+Object.keys(COLLAGE_COUNT).find(k => COLLAGE_COUNT[k] === n)), style: st() },
  pano: { name: 'Panorama', n: [1], span: (n, s) => s || 3, cells: (n, a, R, s) => [[0, 0, s || 3, 1]], style: st() },
};
export function takes(id, n) { const L = LAYOUTS[id]; return L.exact || L.n.length > 2 ? L.n.includes(n) : L.n.length === 2 ? n >= L.n[0] && n <= L.n[1] : L.n[0] === n; }
export const layoutsFor = n => Object.keys(LAYOUTS).filter(id => takes(id, n));
export const newCell = (photo = null, more = {}) => ({ id: uid(), photo, zoom: 1, cx: .5, cy: .5, auto: true, turn: 0, flip: false, fit: 'cover', ...more });

/** True while the crop position is ours to choose. It turns false for good once the person moves, zooms, turns or flips. */
export const isAuto = c => c.auto ?? (c.cx === .5 && c.cy === .5 && (c.zoom || 1) === 1 && !c.turn && !c.flip);
/** A face box grown to a whole head: hair above, chin and a little neck below. */
const headOf = f => ({ l: f.x - f.w * .2, r: f.x + f.w * 1.2, t: Math.max(0, f.y - f.h * .6), b: f.y + f.h * 1.2, area: f.w * f.h });
/** The people who matter: the biggest face and any at least a fifth of its size. */
const heads = faces => { const all = (faces || []).map(headOf).sort((a, b) => b.area - a.area); return all.filter(q => q.area >= all[0].area * .2); };
/**
 * Where to centre the crop so faces stay in with space above them. faces: [{x,y,w,h}] as fractions, [] when we looked
 * and found none, null when nobody has looked. Returns { cx, cy } for a photo that fills a cell of shape cellAR.
 */
export function aim(faces, photoAR, cellAR) {
  const vw = Math.min(1, cellAR / photoAR), vh = Math.min(1, photoAR / cellAR), fit = (v, half) => Math.min(1 - half, Math.max(half, v));
  let who = heads(faces);
  if (!who.length) return { cx: .5, cy: fit(photoAR < .95 ? (faces ? .44 : .37) : .5, vh / 2) };
  // When everyone can't fit, leave out the smallest faces, never half of each.
  const span = (a, lo, hi) => Math.max(...a.map(q => q[hi])) - Math.min(...a.map(q => q[lo]));
  while (who.length > 1 && (span(who, 'l', 'r') > vw || span(who, 't', 'b') > vh)) who = who.slice(0, -1);
  const l = Math.min(...who.map(q => q.l)), r = Math.max(...who.map(q => q.r)), t = Math.min(...who.map(q => q.t)), b = Math.max(...who.map(q => q.b));
  // Faces sit about two fifths down. Then slide the window until the whole head is inside, the top of it first.
  let top = (t + b) / 2 - vh * .4; top = Math.max(top, b - vh); top = Math.min(top, t);
  return { cx: fit((l + r) / 2, vw / 2), cy: fit(top + vh / 2, vh / 2) };
}
/** Share of the heads lost when the photo fills this shape, after aiming. 0 = everyone is whole. */
export function headCut(faces, photoAR, cellAR) {
  const who = heads(faces); if (!who.length) return 0;
  const { cx, cy } = aim(faces, photoAR, cellAR), vw = Math.min(1, cellAR / photoAR) / 2, vh = Math.min(1, photoAR / cellAR) / 2; let all = 0, seen = 0;
  for (const q of who) { const l = Math.max(0, q.l), r = Math.min(1, q.r), b = Math.min(1, q.b); all += (r - l) * (b - q.t); seen += Math.max(0, Math.min(r, cx + vw) - Math.max(l, cx - vw)) * Math.max(0, Math.min(b, cy + vh) - Math.max(q.t, cy - vh)); }
  return all ? Math.max(0, 1 - seen / all) : 0;
}
/** Set the crop of every cell the person has not touched. photoOf(id) → { w, h, faces } or nothing. */
export function aimSection(section, ratio, photoOf) {
  const { w, h } = RATIOS[ratio], rs = rects(section, w, h);
  section.cells.forEach((c, i) => { const p = c.photo && isAuto(c) && photoOf(c.photo); if (!p) return; const q = photoRect(c, rs[i]); Object.assign(c, aim(p.faces, ratioOf(p), q.w / q.h), { auto: true }); });
  return section;
}
const HELD = ['turn', 'flip', 'zoom', 'cx', 'cy', 'auto'];
/** Remember what the person did to each photo, so a new layout or order doesn't undo it. */
export function heldWork(sections) { const m = new Map(); for (const s of sections) for (const c of s.cells) if (c.photo && !isAuto(c) && !m.has(c.photo)) m.set(c.photo, { ...Object.fromEntries(HELD.map(k => [k, c[k]])), auto: false }); return m; }
export function giveBack(sections, held) { for (const s of sections) for (const c of s.cells) if (held.has(c.photo)) Object.assign(c, held.get(c.photo)); return sections; }

/** How badly a photo suits a cell: what is hidden, and much worse, whose head is cut. */
export const shapeLoss = (p, cellAR) => cropLoss(ratioOf(p), cellAR) + headCut(p.faces, ratioOf(p), cellAR) * 1.5;

/** Swap photos between cells of one slide when that hides clearly less of them; otherwise keep the given order. */
export function assign(photos, cells, R) {
  const out = photos.slice(), 
    onEdge = c => c[2] < 1 && Math.floor(c[0] + EPS) !== Math.floor(c[0] + c[2] - EPS),   // a slide edge would cut through this photo
    loss = (p, c) => shapeLoss(p, c[2] / (c[3] * R)) + (onEdge(c) && p.faces?.length ? .8 : 0);
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      if (loss(out[i], cells[i]) + loss(out[j], cells[j]) - loss(out[j], cells[i]) - loss(out[i], cells[j]) > .12) { [out[i], out[j]] = [out[j], out[i]]; moved = true; }
    }
    if (!moved) break;
  }
  return out;
}
/** Build one section. photos: [{id,w,h}]. */
export function makeSection(id, photos, ratio = '4:5', { slides, keep = false, style } = {}) {
  const L = LAYOUTS[id], n = photos.length, R = RATIOS[ratio].h / RATIOS[ratio].w;
  const raw = L.cells(n, photos.map(ratioOf), R, slides), order = keep || id === 'rows' ? photos : assign(photos, raw, R);
  const byId = new Map(photos.filter(Boolean).map(p => [p.id, p]));
  return aimSection({
    id: uid(), layout: id, span: L.span ? L.span(n, slides) : 1, free: !!L.free, deco: L.deco || null, mark: L.deco === 'marked' ? 4 : null,
    style: JSON.parse(JSON.stringify(style || L.style)), texts: [],
    cells: raw.map(([x, y, w, h, rot = 0], i) => newCell(order[i]?.id ?? null, { x, y, w, h, rot, card: !!L.card, fit: L.fit || 'cover' })),
  }, ratio, pid => byId.get(pid));
}
/** Pixel rectangles in section space. Shared edges round to the same pixel, so tiles never leave a hairline. */
export function rects(section, W, H) {
  const { gutter: g = 0, margin: m = 0 } = section.style, total = section.span * W;
  const half = Math.round(g * W) / 2, mg = Math.round(m * W), r = Math.round;
  return section.cells.map(c => {
    if (section.free) { const x = r(c.x * W + half), y = r(c.y * H + half); return { x, y, w: Math.max(2, r((c.x + c.w) * W - half) - x), h: Math.max(2, r((c.y + c.h) * H - half) - y), rot: c.rot || 0 }; }
    const iw = total - 2 * mg, ih = H - 2 * mg, X = v => mg + v / section.span * iw, Y = v => mg + v * ih;
    const x = r(X(c.x)) + (c.x > EPS ? Math.floor(half) : 0), y = r(Y(c.y)) + (c.y > EPS ? Math.floor(half) : 0);
    const x2 = r(X(c.x + c.w)) - (c.x + c.w < section.span - EPS ? Math.ceil(half) : 0), y2 = r(Y(c.y + c.h)) - (c.y + c.h < 1 - EPS ? Math.ceil(half) : 0);
    return { x, y, w: Math.max(2, x2 - x), h: Math.max(2, y2 - y), rot: c.rot || 0 };
  });
}
/** Where the photo itself sits: a polaroid card has a border with a deep bottom edge. */
export const photoRect = (c, r) => { if (!c.card) return r; const b = Math.round(r.w * .06); return { ...r, x: r.x + b, y: r.y + b, w: r.w - 2 * b, h: r.h - b - Math.round(r.w * .2) }; };
/** Placement of a photo in a rectangle: size drawn, offset, and the crop centre after clamping. */
export function place(c, iw, ih, w, h) {
  const [pw, ph] = c.turn % 2 ? [ih, iw] : [iw, ih];
  const s = (c.fit === 'contain' ? Math.min(w / pw, h / ph) : Math.max(w / pw, h / ph)) * (c.zoom || 1), dw = pw * s, dh = ph * s;
  const mid = (v, box, d) => { const half = box / d / 2; return half >= .5 ? .5 : Math.min(1 - half, Math.max(half, v)); };
  const cx = mid(c.cx, w, dw), cy = mid(c.cy, h, dh);
  return { dw, dh, dx: w / 2 - cx * dw, dy: h / 2 - cy * dh, cx, cy, scale: s };
}
export const slideCount = doc => doc.sections.reduce((n, s) => n + s.span, 0);
/** [{section, part, index}] in order, one entry per slide. */
export const slidesOf = doc => doc.sections.flatMap((section, index) => Array.from({ length: section.span }, (_, part) => ({ section, part, index })));
/** When a photo was taken, as far as we know. */
export const timeOf = p => p.takenAt || p.createdAt || 0;
export const usedPhotos = doc => doc.sections.flatMap(s => s.cells.map(c => c.photo).filter(Boolean));
