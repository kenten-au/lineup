// Auto shoot picks the zoom by itself. Pure rules, so tests/zoom.test.mjs can check them.
// It only uses the marked steps (0.5, 1, 2, 5), where phones have a real lens or a sharp middle of the sensor, never the blurry steps between.
const THINGS = ['pet', 'object'];
/**
 * o: { target: from findTarget, coach: the style's rules, zoom, stops, base: the zoom this kind of photo is meant for }
 * → null when zooming can't be judged, else { to: a better step or null, fits: some step gives the right size, centre: the subject has to come to the middle first }
 */
export function planZoom({ target: t, coach: c, zoom, stops = [], base = 1 }) {
  if (!t?.box || !t.size || t.guessed || !c.size || !zoom || stops.length < 2) return null;
  const b = t.box, [lo, hi] = c.size, thing = THINGS.includes(c.target), group = c.target === 'people', small = thing ? Math.max(b.w, b.h) : t.size, low = lo * (thing ? .65 : .9);
  // Half zoom bends faces, so it is only for groups and whole bodies. Without a wide lens this is a one-lens phone, and 5x would only enlarge the dots.
  const steps = stops.filter(v => (v >= 1 || ['people', 'person'].includes(c.target)) && (v <= 2 || stops[0] < 1)); if (!steps.length) return null;
  const edge = group ? .05 : .012, cut = b.x < edge || b.y < .012 || b.x + b.w > 1 - edge || b.y + b.h > .988, big = t.size > hi * 1.1, tiny = small < low;
  if (!cut && !big && !tiny) return { to: null, fits: true, centre: false };
  const inside = v => { const k = v / zoom, m = group ? .08 : .03, at = p => .5 + (p - .5) * k; return at(b.x) > m && at(b.y) > m && at(b.x + b.w) < 1 - m && at(b.y + b.h) < 1 - m; };
  const near = l => l.reduce((a, v) => Math.abs(Math.log(v / base)) < Math.abs(Math.log(a / base)) ? v : a);
  const right = steps.filter(v => small * v / zoom >= low * 1.1 && t.size * v / zoom <= hi), clear = right.filter(inside);
  if (clear.length) { const to = near(clear); return { to: Math.abs(to / zoom - 1) > .05 ? to : null, fits: true, centre: false }; }
  if (tiny && !cut) {
    if (right.length) return { to: null, fits: true, centre: true };
    const most = steps.at(-1); return { to: most > zoom * 1.1 && inside(most) ? most : null, fits: false, centre: false };
  }
  return { to: (big || cut) && steps[0] < zoom * .9 ? steps.filter(v => v < zoom * .9).at(-1) : null, fits: false, centre: false };
}
/** Waits until it is sure, and then rests, so the picture never pumps in and out. */
export function createAutoZoom({ wait = 600, rest = 2500 } = {}) {
  let want = null, since = 0, last = -Infinity;
  return {
    reset() { want = null; last = -Infinity; },
    /** → what planZoom says, plus go: the step to switch to right now, or null. */
    update(o, now) {
      const p = planZoom(o); if (!p?.to) { want = null; return p && { ...p, go: null }; }
      if (p.to !== want) { want = p.to; since = now; }
      if (now - since < wait || now - last < rest) return { ...p, go: null };
      last = now; want = null; return { ...p, go: p.to };
    },
  };
}
