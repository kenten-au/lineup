// Draws a guide on a canvas as a grease-pencil stroke. The geometry comes from overlays.js, so it always matches the camera.
import { overlaySVG } from '../overlays.js';
const NS = 'http://www.w3.org/2000/svg', K = 1000;
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

// Paths are measured at 1000x so short curves are sampled smoothly.
function sample(d) {
  const big = d.replace(/([MLHVQTAaZ])([^MLHVQTAaZ]*)/g, (_, c, args) => {
    const n = (args.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number);
    return c + n.map((v, i) => (c === 'A' || c === 'a') && [2, 3, 4].includes(i % 7) ? v : v * K).join(' ');
  });
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', big);
  const len = p.getTotalLength(), n = Math.max(2, Math.min(260, Math.ceil(len / 7))), out = [];
  for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(len * i / n); out.push([q.x / K, q.y / K]); }
  return out;
}
// Repeatable "random", so a guide doesn't change shape when the window is resized.
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

function strokes(guide, { ratio, flip, focus }, map, size) {
  const list = [...overlaySVG(guide, { ratio, flip }).querySelectorAll('path.g')].map(p => ({ pts: sample(p.getAttribute('d')), faint: p.classList.contains('faint') }));
  const r = rand(guide.length * 7919 + 17), px = Math.max(2.2, Math.min(6, size / 105));
  const out = list.map(({ pts, faint }) => {
    let q = pts.map(([x, y]) => map(flip & 1 ? 1 - x : x, flip & 2 ? 1 - y : y));
    // A hand never goes perfectly straight. Stay within about a pixel so the guide is still exact.
    const a = r() * 6, b = r() * 6, amp = px * .3; let run = 0;
    q = q.map(([x, y], i) => { if (i) run += Math.hypot(x - q[i - 1][0], y - q[i - 1][1]); return [x + Math.sin(run / 120 + a) * amp, y + Math.sin(run / 155 + b) * amp]; });
    return { q, w: faint ? px * .55 : px, alpha: faint ? .6 : 1 };
  });
  if (focus) { // one loose loop round the subject, like marking a pick on a contact sheet
    const [cx, cy] = map(...focus), R = size * .062, q = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60, an = -2.2 + t * 6.9, k = R * (1 + t * .13); q.push([cx + Math.cos(an) * k * 1.08, cy + Math.sin(an) * k]); }
    out.push({ q, w: px * .9, alpha: 1 });
  }
  return out;
}
/** pencil(canvas, 'spiral', {w, h, ratio, flip, map, focus, animate}) → stop function. map turns photo fractions into canvas pixels. */
export function pencil(canvas, guide, { w, h, ratio, flip = 0, map, focus, animate = true }) {
  const dpr = Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d'); g.scale(dpr, dpr); g.lineCap = g.lineJoin = 'round';
  if (!guide) return () => {};
  const list = strokes(guide, { ratio, flip, focus }, map, Math.min(w, h)), noise = rand(4242);
  for (const s of list) { s.len = 0; for (let i = 1; i < s.q.length; i++) s.len += Math.hypot(s.q[i][0] - s.q[i - 1][0], s.q[i][1] - s.q[i - 1][1]); s.done = 0; }
  let t0 = 0;
  for (const s of list) { s.ms = Math.max(240, Math.min(1300, s.len * .95)); s.at = t0; t0 += s.ms * .62; }
  const seg = (s, i) => {
    const [x0, y0] = s.q[i - 1], [x1, y1] = s.q[i];
    const width = s.w * (.92 + .16 * Math.sin(i / 17 + s.len) + noise() * .07);
    const line = (color, lw, dy = 0) => { g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0 + dy); g.lineTo(x1, y1 + dy); g.stroke(); };
    g.globalAlpha = s.alpha; g.globalCompositeOperation = 'destination-over'; line('rgba(14,24,32,.34)', width + 2.2, .8);
    g.globalCompositeOperation = 'source-over'; line('#FFCB1F', width);
    // Waxy grain: tiny gaps where the pencil skips over the print.
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2.2);
    for (let j = 0; j < n; j++) if (noise() < .62) {
      const t = noise(), off = (noise() - .5) * width * 1.1;
      g.globalAlpha = .32 + noise() * .4; g.fillStyle = noise() < .5 ? '#FFE27A' : '#C99300';
      g.fillRect(x0 + (x1 - x0) * t + off, y0 + (y1 - y0) * t + off, .5 + noise() * .9, .5 + noise() * .7);
    }
    g.globalAlpha = 1;
  };
  const upto = (s, t) => { const end = Math.round(ease(Math.max(0, Math.min(1, t))) * (s.q.length - 1)); while (s.done < end) seg(s, ++s.done); };
  if (!animate || still()) { list.forEach(s => upto(s, 1)); return () => {}; }
  let raf, begin;
  const frame = now => { begin ??= now + 180; let busy = false; for (const s of list) { const t = (now - begin - s.at) / s.ms; upto(s, t); if (t < 1) busy = true; } if (busy) raf = requestAnimationFrame(frame); };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
