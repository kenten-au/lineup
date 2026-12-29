// Crop maths, free of the DOM so it can be tested.
// A crop is {x,y,w,h} in fractions of the photo's own frame, with the photo turned by `angle` degrees (clockwise) about its centre behind it.
const rad = a => a * Math.PI / 180;
export const FULL = { x: 0, y: 0, w: 1, h: 1 };

/** True when no corner of the crop would show empty space. W and H are the photo's size in pixels. */
export function inside(r, angle, W, H) {
  const c = Math.cos(rad(angle)), s = Math.sin(rad(angle)), e = 1e-6;
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].every(([x, y]) => {
    const px = (x - .5) * W, py = (y - .5) * H;
    return Math.abs(px * c + py * s) <= W / 2 * (1 + e) && Math.abs(py * c - px * s) <= H / 2 * (1 + e);
  });
}
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });
/** Go from a valid crop toward another one, as far as the photo allows. */
export function toward(from, to, angle, W, H) {
  if (inside(to, angle, W, H)) return to;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; inside(mix(from, to, m), angle, W, H) ? lo = m : hi = m; }
  return mix(from, to, lo);
}
/** Shrink a crop around its centre until it fits the turned photo. */
export function shrink(r, angle, W, H) {
  if (inside(r, angle, W, H)) return r;
  let cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (!inside({ x: cx, y: cy, w: 0, h: 0 }, angle, W, H)) cx = cy = .5;
  return toward({ x: cx, y: cy, w: 0, h: 0 }, { x: cx - r.w / 2, y: cy - r.h / 2, w: r.w, h: r.h }, angle, W, H);
}
/** Largest centred crop with a pixel ratio (width / height). */
export function fitRatio(ratio, W, H) {
  const k = ratio * H / W, w = Math.min(1, k), h = Math.min(1, 1 / k);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
/** Where a crop ends up when the photo is turned a quarter clockwise. */
export const quarter = r => ({ x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w });
