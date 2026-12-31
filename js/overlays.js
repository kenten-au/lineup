// Composition guides as SVG. The same drawing is used on reference photos, the live viewfinder and the after-shot review.
const NS = 'http://www.w3.org/2000/svg', PHI = 1.6180339887;
export const OVERLAYS = {
  thirds: { name: 'Rule of thirds', short: 'Thirds' }, phi: { name: 'Golden ratio grid', short: 'Golden grid' },
  spiral: { name: 'Golden spiral', short: 'Spiral', flips: 4 }, triangle: { name: 'Golden triangles', short: 'Triangles', flips: 2 },
  centre: { name: 'Centred', short: 'Centre' }, symmetry: { name: 'Symmetry', short: 'Symmetry' },
  portrait: { name: 'Eye line and headroom', short: 'Eye line' }, fullbody: { name: 'Head and feet lines', short: 'Head to toe' },
  group: { name: 'Safe zone for faces', short: 'Safe zone' }, layers: { name: 'Front, middle, back', short: 'Layers' },
  leading: { name: 'Leading lines', short: 'Lines' }, frame: { name: 'Frame within a frame', short: 'Frame' },
  // Outlines of one kind of subject (only: true). They are offered only for the kinds that use them.
  plate: { name: 'Plate', short: 'Plate', only: true }, glass: { name: 'Glass', short: 'Glass', only: true }, plates: { name: 'Plates from above', short: 'Plates', only: true },
  dining: { name: 'People around a table', short: 'Table', only: true }, hands: { name: 'Hands above a bowl', short: 'Hands', only: true },
  face: { name: 'Face', short: 'Face', only: true }, bust: { name: 'Head and shoulders', short: 'Head', only: true }, beside: { name: 'Person beside a view', short: 'Person', flips: 2, only: true },
  horizon: { name: 'Hills and horizon', short: 'Horizon', only: true }, passers: { name: 'People in a street', short: 'People', only: true },
  loupe: { name: 'Magnifying glass', short: 'Close-up', only: true }, item: { name: 'Item on a table', short: 'Item', only: true }, ears: { name: 'Pet head', short: 'Pet', only: true },
};
/** The guides to choose from for a style: its own first, then the general ones. */
export const guidesFor = own => [...own, ...Object.keys(OVERLAYS).filter(k => !own.includes(k) && !OVERLAYS[k].only)];
/** Outlines of a subject. w keeps their shape in a wide picture. */
function subject(id, w) {
  const X = v => .5 + v * w, faint = d => ({ d, faint: true });
  const oval = (x, y, rx, ry) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`, round = (x, y, r) => oval(x, y, r * w * 4 / 3, r);
  // Someone standing: a head, and a body from the shoulders down to y2.
  const person = (x, y1, y2, r) => { const a = v => x + v * r * w; return [round(x, y1 + r, r), `M${a(-1.9)} ${y2}V${y1 + r * 4}Q${a(-1.9)} ${y1 + r * 2.6} ${a(-.6)} ${y1 + r * 2.5}H${a(.6)}Q${a(1.9)} ${y1 + r * 2.6} ${a(1.9)} ${y1 + r * 4}V${y2}`]; };
  switch (id) {
    case 'plates': return [round(X(-.15), .3, .19), round(X(.27), .57, .19), round(X(-.13), .77, .16)];
    case 'dining': return [round(X(-.27), .32, .1), round(X(.27), .32, .1), `M0 .84Q.5 .64 1 .84`];
    case 'hands': return [round(X(.14), .42, .19), oval(.5, .76, .34 * w, .05), `M${X(-.34)} .76Q${X(-.3)} .97 .5 .97T${X(.34)} .76`];
    case 'face': return [oval(.5, .37, .25 * w, .23), faint(`M${X(-.2)} .36H${X(.2)}`)];
    case 'bust': return [oval(.5, .34, .19 * w, .18), `M${X(-.42)} 1V.8Q${X(-.42)} .63 ${X(-.1)} .6V.51M${X(.42)} 1V.8Q${X(.42)} .63 ${X(.1)} .6V.51`, faint('M0 .333H1')];
    case 'beside': return [...person(2 / 3, .36, 1, .065), 'M0 .333H1'];
    case 'horizon': return ['M0 .667H1', faint('M0 .4L.17 .24L.31 .36L.53 .14L.71 .33L.84 .25L1 .38')];
    case 'passers': return [...person(X(-.15), .1, .84, .062), ...person(X(.19), .14, .88, .062)];
    case 'loupe': return [round(.5, .52, .24), `M${X(.235)} .695L${X(.41)} .84`];
    case 'item': return [`M${X(-.25)} .24H${X(.25)}V.8H${X(-.25)}Z`, faint(`M0 .66H${X(-.25)}M${X(.25)} .66H1`)];
    case 'ears': return [`M${X(-.27)} .36L${X(-.31)} .13L${X(-.11)} .23Q.5 .2 ${X(.11)} .23L${X(.31)} .13L${X(.27)} .36Q${X(.31)} .5 ${X(.17)} .6Q.5 .69 ${X(-.17)} .6Q${X(-.31)} .5 ${X(-.27)} .36Z`, faint(`M${X(-.22)} .38H${X(.22)}`)];
    default: return [];
  }
}
/** Paths in 0-1 space. flip: 0-3 mirrors (bit 1 = left/right, bit 2 = top/bottom). */
function shapes(id, portraitFrame) {
  const L = (a, b, c, d) => `M${a} ${b}L${c} ${d}`, circle = (x, y, r, k) => `M${x - r} ${y}a${r} ${r * k} 0 1 0 ${2 * r} 0a${r} ${r * k} 0 1 0 ${-2 * r} 0`;
  const t = 1 / 3, u = 2 / 3, p = 1 - 1 / PHI, q = 1 / PHI, k = portraitFrame ? .75 : 1.33;
  switch (id) {
    case 'thirds': return [L(t, 0, t, 1), L(u, 0, u, 1), L(0, t, 1, t), L(0, u, 1, u)];
    case 'phi': return [L(p, 0, p, 1), L(q, 0, q, 1), L(0, p, 1, p), L(0, q, 1, q)];
    case 'centre': return [L(.5, 0, .5, 1), L(0, .5, 1, .5), circle(.5, .5, .24, k)];
    case 'symmetry': return [L(.5, 0, .5, 1), L(.12, 0, .12, 1), L(.88, 0, .88, 1)];
    case 'portrait': return [L(0, .08, 1, .08), L(0, t, 1, t), L(t, 0, t, 1), L(u, 0, u, 1)];
    case 'fullbody': return [L(0, .1, 1, .1), L(0, .92, 1, .92), L(.5, 0, .5, 1)];
    case 'group': return [`M.12 .12H.88V.9H.12Z`, L(0, t, 1, t)];
    case 'layers': return [L(0, t, 1, t), L(0, u, 1, u)];
    case 'leading': return [L(0, 1, .5, t), L(1, 1, .5, t), L(.28, 1, .5, t), L(.72, 1, .5, t)];
    case 'frame': return [`M.16 1V.34Q.16 .1 .5 .1T.84 .34V1`];
    case 'triangle': { const f = .5; return [L(0, 1, 1, 0), L(0, 0, f * .72, 1 - f * .72), L(1, 1, 1 - f * .72, f * .72)]; }
    case 'plate': return [circle(.5, .5, portraitFrame ? .4 : .31, k), { d: circle(.5, .5, portraitFrame ? .27 : .21, k), faint: true }];
    // A tall glass: the rim at the top, the sides and the foot. Narrower in a wide picture, so it keeps its shape.
    case 'glass': { const w = portraitFrame ? 1 : .5, X = v => .5 + v * w, r = .33 * w; return [`M${X(-.33)} .2a${r} .045 0 1 0 ${2 * r} 0a${r} .045 0 1 0 ${-2 * r} 0`, `M${X(-.33)} .2L${X(-.23)} .85A${.23 * w} .035 0 0 0 ${X(.23)} .85L${X(.33)} .2`]; }
    case 'spiral': return spiral(portraitFrame);
    default: return subject(id, portraitFrame ? 1 : .5625);
  }
}
function spiral(portrait) {
  // Quarter arcs through a chain of golden rectangles, drawn once and stretched to the frame.
  const pt = (x, y) => { x /= PHI; return portrait ? `${y} ${x}` : `${x} ${y}`; };
  const sq = []; let d = `M${pt(0, 1)}`, ox = 0, oy = 0, s = 1; const sweep = portrait ? 0 : 1;
  const arc = (r, x, y) => { const rx = portrait ? r : r / PHI, ry = portrait ? r / PHI : r; d += `A${rx} ${ry} 0 0 ${sweep} ${pt(x, y)}`; };
  for (let i = 0; i < 3; i++) {
    const a = s, b = s / PHI, c = b / PHI, e = c / PHI, W = s * PHI;
    arc(a, ox + a, oy); sq.push(`M${pt(ox + a, oy)}L${pt(ox + a, oy + a)}`);
    arc(b, ox + W, oy + b); sq.push(`M${pt(ox + a, oy + b)}L${pt(ox + W, oy + b)}`);
    arc(c, ox + W - c, oy + a); arc(e, ox + a, oy + a - e);
    ox += a; oy += b; s = s / PHI ** 4;
  }
  return [d, ...sq.slice(0, 4).map(x => ({ d: x, faint: true }))];
}
/** Where the eye should land for a guide, as fractions. Used by coaching and by labels. */
export function targets(id, flip = 0) {
  const t = 1 / 3, u = 2 / 3, p = .382, q = .618;
  const four = (a, b) => [[a, a], [b, a], [a, b], [b, b]];
  switch (id) {
    case 'thirds': return four(t, u); case 'phi': return four(p, q);
    case 'portrait': return [[t, t], [.5, t], [u, t]]; case 'fullbody': return [[.5, .5]]; case 'leading': return [[.5, t]];
    case 'spiral': return [mirror([.724, .724], flip)];
    case 'triangle': return [[.36, .64], [.64, .36]].map(v => mirror(v, flip));
    case 'beside': return [mirror([2 / 3, .5], flip)]; case 'horizon': return [[.5, 2 / 3]];
    default: return [[.5, .5]];
  }
}
const mirror = ([x, y], f) => [f & 1 ? 1 - x : x, f & 2 ? 1 - y : y];
/** The flip (0-3) that puts the spiral's centre nearest a point. */
export const bestFlip = ([x, y]) => (x < .5 ? 1 : 0) | (y < .5 ? 2 : 0);
/** overlaySVG('spiral', {ratio: w/h, flip, draw:true}) → absolutely positioned SVG that fills its parent. */
export function overlaySVG(id, { ratio = .75, flip = 0, draw = false } = {}) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 1 1'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'guide-svg' + (draw ? ' draw' : '')); s.setAttribute('aria-hidden', 'true');
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('transform', `translate(${flip & 1 ? 1 : 0} ${flip & 2 ? 1 : 0}) scale(${flip & 1 ? -1 : 1} ${flip & 2 ? -1 : 1})`);
  const list = shapes(id, ratio < 1).map(x => typeof x === 'string' ? { d: x } : x);
  for (const cls of ['g-shadow', 'g']) for (const { d, faint } of list) {
    if (draw && cls === 'g-shadow') continue;
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls + (faint ? ' faint' : '')); if (draw) p.setAttribute('pathLength', '1'); g.append(p);
  }
  s.append(g); return s;
}
