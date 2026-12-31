// The full-size version of an edit: always from the untouched photo, in one pass, so nothing is compressed twice.
import { makeCanvas, context } from '../images.js';
import { outline, loadVision, detect } from '../vision.js';
import { peopleFrom, wholePerson } from './people.js';
import { cropPreview, renderCrop, EMPTY } from './crop.js';
import { createRenderer, prepare, guideFor } from './develop-gl.js';
import { analyse, values, isPlain, usesSubject, sunFor } from './looks.js';

const TILE = 2048, EDGE = 8;
/** Everything the renderer needs to know about one cropped photo. */
export async function study(blob, crop) {
  const small = await cropPreview(blob, crop || EMPTY, 1200), prep = prepare(small);
  return { small, prep, facts: analyse(prep.pixels, prep.w, prep.h), masks: new Map() };
}
/** Everyone in the photo, and the things in it. Looked for once. Without this a tap still works, it only knows less. */
export const whoIsIn = s => s.who ||= (async () => { try { await loadVision({ objects: true }); const found = await detect(s.small, { objects: true, fine: true }); return { people: peopleFrom(found), objects: found.objects }; } catch (e) { console.warn('No people found', e); return { people: [], objects: [] }; } })();
/** One outline, or null when there is none. Remembered for each line of points. */
async function trace(s, points) {
  const key = points.map(p => p.map(v => v.toFixed(3)).join()).join(' ');
  if (!s.masks.has(key)) {
    const m = await outline(s.small, points).catch(e => { console.warn('Using a soft oval instead of an outline', e); return null; });
    let area = 0; if (m) for (const v of m.data) area += v; area = m ? area / m.data.length : 0;
    s.masks.set(key, m && area > .004 && area < .93 ? { ...m, area } : null);   // nothing, or everything, isn't a subject
  }
  return s.masks.get(key);
}
/** A whole person. A scarf or a blanket may stop the outline at the chest, so then it looks once more with a longer line. Growing a lot means it took in the wall. */
async function tracePerson(s, { line, deeper }) {
  const m = await trace(s, line); if (!m || !deeper) return m;
  const at = m.data[Math.min(m.h - 1, deeper[1] * m.h | 0) * m.w + Math.min(m.w - 1, deeper[0] * m.w | 0)]; if (at > .5) return m;
  const more = await trace(s, [...line, deeper]); return more && more.area < m.area * 1.5 ? more : m;
}
/** The outline of the chosen subject. A tap on someone's face, hair or clothes means the whole person, so nothing they wear is treated as background. */
export async function maskAt(s, point) {
  const hit = wholePerson((await whoIsIn(s)).people, point);
  if (hit?.sure) { const m = await tracePerson(s, hit.person); if (m) return m; }
  const tapped = await trace(s, [point]); if (!hit || hit.sure) return tapped;
  const all = await tracePerson(s, hit.person); if (!all || !tapped) return all || tapped;
  // A cup in someone's hand is its own thing. A sleeve isn't.
  let shared = 0; for (let i = 0; i < all.data.length; i++) shared += Math.min(all.data[i], tapped.data[i]);
  return shared / all.data.length > tapped.area * .6 && tapped.area > all.area * .06 ? all : tapped;
}
/** Everyone who was tapped, as one outline. */
export async function maskFor(s, edit, subject = edit.subject || [.5, .5]) {
  const list = []; for (const p of [subject, ...(edit.also || [])]) { const m = await maskAt(s, p); if (m) list.push(m); }
  if (list.length < 2) return list[0] || null;
  const data = Float32Array.from(list[0].data); for (const m of list.slice(1)) for (let i = 0; i < data.length; i++) if (m.data[i] > data[i]) data[i] = m.data[i];
  return { ...list[0], data };
}
export const placeFor = (edit, facts) => { const subject = edit.subject || [.5, .5]; return { subject, reach: edit.reach || .26, sun: edit.sun || sunFor(facts, subject), mid: facts.mid }; };

/** → { blob, reduced }, or null when the person backs out. `known` is a study of the same crop, when there is one. */
export async function renderEdit(blob, { crop = null, light = null } = {}, known = null) {
  const s = light && (known || await study(blob, crop));
  if (!light || isPlain(light, s.facts)) return renderCrop(blob, crop || EMPTY);
  const v = values(light, s.facts), place = placeFor(light, s.facts), guide = guideFor(s.prep, usesSubject(v) ? await maskFor(s, light, place.subject) : null, place);
  const r = createRenderer(), part = makeCanvas(1, 1);
  try {
    return await renderCrop(blob, crop || EMPTY, async (g, paint, W, H) => {
      r.setPicture(s.small, guide, W, H);
      const side = Math.min(TILE, r.most - EDGE * 2);
      for (let y = 0; y < H; y += side) for (let x = 0; x < W; x += side) {
        const w = Math.min(side, W - x), h = Math.min(side, H - y), ox = Math.max(0, x - EDGE), oy = Math.max(0, y - EDGE);
        const pw = Math.min(W, x + w + EDGE) - ox, ph = Math.min(H, y + h + EDGE) - oy;   // a few extra pixels, so sharpening has no seams
        part.width = pw; part.height = ph; const p = context(part); p.fillStyle = '#fff'; p.fillRect(0, 0, pw, ph); p.save(); p.translate(-ox, -oy); paint(p, W, H); p.restore();
        r.draw(v, place, { source: part, tile: [ox / W, oy / H, pw / W, ph / H], view: [x / W, y / H, w / W, h / H], width: w, height: h });
        if (r.lost) throw new Error('This device ran out of memory. Close other tabs and try again.');
        g.drawImage(r.canvas, x, y); await new Promise(f => setTimeout(f));
      }
    });
  } finally { r.free(); part.width = part.height = 0; if (!known) s.small.width = s.small.height = 0; }
}
