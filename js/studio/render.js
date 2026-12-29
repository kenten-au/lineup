// One renderer for the mini previews, the editor and the export, so what you see is what you get.
import { makeCanvas, context, loadImage } from '../images.js';
import { current } from '../store.js';
import { rects, photoRect, place } from './templates.js';

export const TYPE = {
  headline: { name: 'Headline', font: s => `condensed 800 ${s}px Archivo, sans-serif`, line: .98 },
  wide: { name: 'Wide', font: s => `expanded 640 ${s}px Archivo, sans-serif`, line: 1.18 },
  plain: { name: 'Plain', font: s => `normal 450 ${s}px Archivo, sans-serif`, line: 1.3 },
};
/** Never rejects: if the typeface can't load, the system one is used everywhere. */
export const loadType = () => Promise.all(Object.values(TYPE).map(t => document.fonts.load(t.font(40), 'Aa').catch(() => [])));
/** Hand canvas memory back at once. iPhone has a small limit and is slow to clean up by itself. */
export const release = el => el.querySelectorAll('canvas').forEach(c => { c.width = c.height = 0; });
const pen = makeCanvas(4, 4).getContext('2d');
/** Wrap text and measure its box. x is in slide widths, y in slide heights, size in slide widths. */
export function textBox(t, W, H) {
  const size = t.size * W, style = TYPE[t.style] || TYPE.plain, max = (t.w || .86) * W, lines = [];
  pen.font = style.font(100); const wide = s => pen.measureText(s).width * size / 100;
  for (const para of (t.text || ' ').split('\n')) { let line = ''; for (const word of para.split(' ')) { const next = line ? line + ' ' + word : word; if (line && wide(next) > max) { lines.push(line); line = word; } else line = next; } lines.push(line); }
  return { lines, size, lh: size * style.line, x: t.x * W, y: t.y * H, w: Math.max(size * .5, ...lines.map(wide)), h: lines.length * size * style.line };
}
const box = (g, x, y, w, h, r) => { g.beginPath(); if (r > 0) g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); else g.rect(x, y, w, h); };
const colorOf = bg => ({ white: '#FFFFFF', black: '#0B0C0D' })[bg.type] || bg.color || '#FFFFFF';

/** Safari has no canvas blur, so shrink the photo to a few pixels and enlarge it again in steps. */
function blurred(img, w, h) {
  const k = 40 / Math.max(w, h), a = makeCanvas(Math.max(6, w * k), Math.max(6, h * k)); let g = context(a);
  const p = place({ turn: 0, cx: .5, cy: .5, zoom: 1.15, fit: 'cover' }, img.naturalWidth || img.width, img.naturalHeight || img.height, a.width, a.height);
  g.imageSmoothingQuality = 'high'; g.drawImage(img, p.dx, p.dy, p.dw, p.dh);
  let c = a; for (const f of [.25, 2, 2, 2, 2]) { const n = makeCanvas(Math.max(3, c.width * f), Math.max(3, c.height * f)); g = context(n); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, n.width, n.height); c.width = 0; c = n; }
  return c;
}
function paintPhoto(g, c, r, img, radius) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, p = place(c, iw, ih, r.w, r.h);
  g.save();
  if (c.fit === 'contain') box(g, Math.max(r.x, r.x + p.dx), Math.max(r.y, r.y + p.dy), Math.min(r.w, p.dw), Math.min(r.h, p.dh), radius); else box(g, r.x, r.y, r.w, r.h, radius);
  g.clip(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (!c.turn && !c.flip) g.drawImage(img, r.x + p.dx, r.y + p.dy, p.dw, p.dh);
  else { const [w, h] = c.turn % 2 ? [p.dh, p.dw] : [p.dw, p.dh]; g.translate(r.x + p.dx + p.dw / 2, r.y + p.dy + p.dh / 2); if (c.flip) g.scale(-1, 1); g.rotate(c.turn * Math.PI / 2); g.drawImage(img, -w / 2, -h / 2, w, h); }
  g.restore();
}
function filmMarks(g, section, W, H) {
  const total = section.span * W, holes = Math.round(section.span * 11), step = total / holes, hw = step * .46, hh = step * .62;
  for (let i = 0; i < holes; i++) for (const y of [.075 * H, .925 * H - hh]) { g.fillStyle = '#F3F1EA'; box(g, (i + .27) * step, y, hw, hh, hw * .2); g.fill(); }
  g.fillStyle = '#E9A23B'; g.font = `condensed 600 ${W * .021}px Archivo, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
  section.cells.forEach((c, i) => { g.fillText(String(i + 1), c.x * W + W * .012, .167 * H); g.fillText(`${i + 1}A`, (c.x + c.w * .5) * W, .167 * H); });
}
function pencilMarks(g, section, W, H) {
  g.fillStyle = '#B9BDBF'; g.font = `condensed 600 ${W * .02}px Archivo, sans-serif`; g.textBaseline = 'top'; g.textAlign = 'left';
  section.cells.forEach((c, i) => g.fillText(String(i + 1), c.x * W, (c.y + c.h) * H + W * .008));
  const c = section.cells[section.mark]; if (!c) return;
  const cx = (c.x + c.w / 2) * W, cy = (c.y + c.h / 2) * H, rx = c.w * W * .60, ry = c.h * H * .60;
  // Two loose turns of a wax pencil: a soft body with dry edges.
  const path = off => { g.beginPath(); for (let i = 0; i <= 130; i++) { const a = -2.2 + i / 130 * Math.PI * 2.32, k = 1 + .035 * Math.sin(a * 2.3 + 1) - i / 130 * .07; const x = cx + Math.cos(a) * rx * k + off, y = cy + Math.sin(a) * ry * k * 1.02 + off * .6 + (i / 130) * ry * .05; i ? g.lineTo(x, y) : g.moveTo(x, y); } };
  g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#FFCB1F';
  g.globalAlpha = .96; g.lineWidth = W * .0085; path(0); g.stroke(); g.globalAlpha = .55; g.lineWidth = W * .003; path(W * .0048); g.stroke(); path(-W * .0046); g.stroke(); g.restore();
}
/**
 * Paint one slide. A generator: it yields a photo id and is given back a picture (or null), so previews can
 * answer from memory at once and the export can decode one original at a time.
 */
export function* paintSlide(g, section, part, W, H, { empty = false } = {}) {
  const { bg, radius = 0 } = section.style, R = Math.round(radius * W), rs = rects(section, W, H);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = bg.type === 'blur' ? '#26323A' : colorOf(bg); g.fillRect(0, 0, W, H);
  if (bg.type === 'blur') {
    const img = yield bg.photo || section.cells.find(c => c.photo)?.photo;
    if (img) { const b = blurred(img, section.span * W, H); g.imageSmoothingQuality = 'high'; g.drawImage(b, -part * W, 0, section.span * W, H); b.width = 0; g.fillStyle = 'rgba(8,14,18,.22)'; g.fillRect(0, 0, W, H); }
  }
  g.translate(-part * W, 0);
  for (let i = 0; i < section.cells.length; i++) {
    const c = section.cells[i], r = rs[i], pad = c.card || r.rot ? r.w * .2 : 0;
    if (r.x - pad >= (part + 1) * W || r.x + r.w + pad <= part * W) continue;
    const img = c.photo ? yield c.photo : null, q = photoRect(c, r);
    g.save();
    if (r.rot) { g.translate(r.x + r.w / 2, r.y + r.h / 2); g.rotate(r.rot * Math.PI / 180); g.translate(-r.x - r.w / 2, -r.y - r.h / 2); }
    if (c.card) { g.save(); g.shadowColor = 'rgba(20,30,38,.34)'; g.shadowBlur = W * .024; g.shadowOffsetY = W * .008; g.fillStyle = '#FDFCF9'; box(g, r.x, r.y, r.w, r.h, W * .004); g.fill(); g.restore(); }
    if (img) paintPhoto(g, c, q, img, R);
    else if (empty) { box(g, q.x, q.y, q.w, q.h, R); g.fillStyle = 'rgba(128,146,156,.32)'; g.fill(); }
    g.restore();
  }
  if (section.deco === 'film') filmMarks(g, section, W, H);
  if (section.deco === 'marked') pencilMarks(g, section, W, H);
  for (const t of section.texts) {
    const b = textBox(t, W, H); g.font = TYPE[t.style].font(b.size); g.fillStyle = t.color; g.textBaseline = 'middle'; g.textAlign = t.align;
    const x = t.align === 'center' ? b.x + b.w / 2 : t.align === 'right' ? b.x + b.w : b.x;
    b.lines.forEach((line, i) => g.fillText(line, x, b.y + (i + .5) * b.lh));
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
/** Paint now, with pictures already in memory. */
export function paintNow(g, section, part, W, H, get, opts) { const it = paintSlide(g, section, part, W, H, opts); let s = it.next(); while (!s.done) s = it.next(get(s.value) || null); }
/** Paint from the stored originals, holding one decoded photo at a time. */
export async function paintFull(g, section, part, W, H, blobOf, onMissing) {
  const it = paintSlide(g, section, part, W, H); let s = it.next(), url, img;
  const free = () => { if (img) img.src = ''; if (url) URL.revokeObjectURL(url); url = img = null; };
  try {
    while (!s.done) { free(); const blob = await blobOf(s.value); if (blob) { url = URL.createObjectURL(blob); img = await loadImage(url).catch(() => null); } if (!img) onMissing?.(s.value); s = it.next(img); }
  } finally { free(); }
}
const seen = new Map(); let blind = false;
/** Faces in one photo, remembered for this visit. null when this browser can't look. */
async function facesIn(id, k, img) {
  const key = id + ':' + k; if (seen.has(key)) return seen.get(key); if (blind) return null;
  try {
    const v = await import('../vision.js'); await v.loadVision({ objects: false }); const r = await v.detect(img, { objects: false });
    const f = r.faces.map(q => Object.fromEntries(['x', 'y', 'w', 'h'].map(n => [n, +q[n].toFixed(4)]))); seen.set(key, f); await new Promise(done => setTimeout(done, 16)); return f;
  } catch (e) { blind = true; console.info('Faces are not used for cropping here', e); return null; }
}
/** Keeps small versions of photos in memory for previews, plus a few larger ones for what is on screen. */
export class Bank {
  constructor(onload) { this.recs = new Map(); this.small = new Map(); this.big = new Map(); this.wait = new Set(); this.onload = onload; this.dead = false; }
  async add(recs) {
    await Promise.all(recs.filter(Boolean).map(async raw => { const p = current(raw), url = URL.createObjectURL(p.thumb || p.blob); this.recs.set(raw.id, { ...p, url }); try { this.small.set(raw.id, await loadImage(url)); } catch { /* shown as empty */ } }));
    if (this.dead) this.dispose();
  }
  /** Look for faces in the background. `known` holds what a draft already found: { id: { k, f } }. Resolves true when something new was found. */
  async look(ids, known = {}, each) {
    let found = false;
    for (const id of ids) {
      const p = this.recs.get(id), img = this.small.get(id); if (this.dead) return false; if (!p || !img || p.faces) continue;
      const k = p.blob?.size || 0, had = known[id]?.k === k ? known[id].f : null, f = had || await facesIn(id, k, img); if (!f) return found;
      if (this.dead) return false; if (this.recs.get(id) !== p) continue; p.faces = f; known[id] = { k, f }; if (f.length) found = true; if (!had) each?.(id);
    }
    return found;
  }
  has(id) { return this.recs.has(id); }
  rec(id) { return this.recs.get(id); }
  photos(ids) { return ids.map(id => this.recs.get(id)).filter(Boolean); }
  drop(id) { const r = this.recs.get(id); if (r) URL.revokeObjectURL(r.url); this.recs.delete(id); this.small.delete(id); this.big.delete(id); }
  get(id, px = 0) {
    if (px > 700 && this.recs.has(id)) {
      const b = this.big.get(id); if (b) { this.big.delete(id); this.big.set(id, b); return b; }
      if (!this.wait.has(id)) { this.wait.add(id); this.queue = (this.queue || Promise.resolve()).then(() => this.sharpen(id)); }
    }
    return this.small.get(id);
  }
  async sharpen(id) {
    const p = this.recs.get(id); if (this.dead || !p) return;
    const url = URL.createObjectURL(p.blob);
    try { const img = await loadImage(url), k = Math.min(1, 1500 / Math.max(img.naturalWidth, img.naturalHeight)), c = makeCanvas(img.naturalWidth * k, img.naturalHeight * k), g = context(c); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); img.src = ''; if (this.recs.get(id) === p) this.big.set(id, c); while (this.big.size > 8) { const [k0, old] = this.big.entries().next().value; old.width = 0; this.big.delete(k0); } this.onload?.(id); }
    catch { /* the small version stays */ } finally { URL.revokeObjectURL(url); this.wait.delete(id); }
  }
  dispose() { this.dead = true; for (const c of this.big.values()) c.width = 0; for (const r of this.recs.values()) URL.revokeObjectURL(r.url); this.small.clear(); this.big.clear(); this.recs.clear(); }
}
/** A few colours that are really in the photo, most common first. */
export function sampleColors(img, want = 5) {
  const c = makeCanvas(32, 32), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data, bins = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; bins.set(k, b); }
  const out = []; for (const [n, r, gg, b] of [...bins.values()].sort((a, b) => b[0] - a[0])) { const q = [r / n, gg / n, b / n]; if (out.every(o => Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) > 46)) out.push(q); if (out.length === want) break; }
  return out.map(q => '#' + q.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
}
/** A small canvas of one slide. */
export function mini(section, part, ratio, cssW, bank) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(cssW * dpr), H = Math.round(W * ratio.h / ratio.w), c = makeCanvas(W, H);
  c.style.width = cssW + 'px'; c.style.height = H / dpr + 'px'; c.setAttribute('aria-hidden', 'true'); paintNow(context(c), section, part, W, H, id => bank.get(id), { empty: true }); return c;
}
