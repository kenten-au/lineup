// Finds faces and things in a video, image or canvas. Everything runs on the device, from vendor/mediapipe.
//
//   await loadVision({ objects: false })     lazy, safe to call twice, rejects when the browser can't run it
//   await detect(source, { objects, fine })  → { faces:[{x,y,w,h,score,eyes:[x,y]|null,turn}], objects:[{label,score,x,y,w,h}] }
//   await outline(source, [[x, y], ...])     → { data: 0-1 for every pixel, w, h }: the thing at that point, or the one thing a line of points runs through
//   await gist(source)                       → 1024 numbers that say what the whole picture is like, for camera/guess.js
//   measure(source, box?)                    → { brightness, contrast, clippedLight, clippedDark, sharpness, subject }   (not async)
//
// All positions are fractions 0-1 of the picture as displayed. `turn` is -1 to 1: which side of the picture the face looks toward.
// `fine` also searches overlapping parts of the picture, which finds small faces. It is on by default for still pictures.
// Sources are always copied to a small canvas first, so a 48-megapixel photo is as safe as a video frame.
import { makeCanvas } from './images.js';

const at = p => new URL('../vendor/mediapipe/' + p, import.meta.url).href;
const MODELS = { face: 'models/blaze_face_short_range.tflite', object: 'models/efficientdet_lite0.tflite', outline: 'models/interactive_segmentation.task', scene: 'models/mobilenet_v3_small.tflite' };
const tasks = {};            // kind → promise of a detector
let lib, queue = Promise.resolve();

/** One at a time: the WASM loader uses a global, and detectors must never overlap. */
function inLine(fn) { const run = queue.then(fn); queue = run.catch(() => {}); return run; }

async function create(kind, delegate) {
  lib ||= import(at('vision_bundle.mjs')).catch(e => { lib = null; throw e; });
  const m = await lib, files = await m.FilesetResolver.forVisionTasks(at('wasm'));
  const base = { baseOptions: { modelAssetPath: at(MODELS[kind]), delegate }, runningMode: 'IMAGE' };
  if (kind === 'outline') return m.InteractiveSegmenter.createFromOptions(files, { baseOptions: base.baseOptions });
  if (kind === 'scene') return m.ImageEmbedder.createFromOptions(files, { ...base, l2Normalize: true });
  return kind === 'face' ? m.FaceDetector.createFromOptions(files, { ...base, minDetectionConfidence: .55 })
    : m.ObjectDetector.createFromOptions(files, { ...base, scoreThreshold: .35, maxResults: 10 });
}
function task(kind) {
  return tasks[kind] ||= inLine(async () => {
    if (typeof WebAssembly !== 'object') throw new Error('Live coaching isn\'t supported in this browser');
    const blank = makeCanvas(64, 64); blank.getContext('2d').fillRect(0, 0, 64, 64);
    let last;
    for (const delegate of kind === 'scene' ? ['CPU'] : ['GPU', 'CPU']) {   // the scene model is small, and its numbers must be the same everywhere
      let t;
      try { t = await create(kind, delegate); if (kind === 'outline') { t.setImage(blank); t.segment(touch(.5, .5)).close(); } else if (kind === 'scene') t.embed(blank); else t.detect(blank); return t; }   // a trial run catches GPUs that load but can't work
      catch (e) { last = e; try { t?.close(); } catch { /* already gone */ } }
    }
    throw last;
  }).catch(e => { delete tasks[kind]; throw e; });
}
export async function loadVision({ objects = false } = {}) {
  await task('face');
  if (objects) await task('object');
}

const sizeOf = s => [s.videoWidth || s.naturalWidth || s.width || 0, s.videoHeight || s.naturalHeight || s.height || 0];
const isVideo = s => typeof HTMLVideoElement !== 'undefined' && s instanceof HTMLVideoElement;
let work;
function shrink(source, side) {
  const [w, h] = sizeOf(source);
  if (!w || !h || (isVideo(source) && source.readyState < 2)) return null;
  const k = Math.min(1, side / Math.max(w, h)), c = work ||= makeCanvas(1, 1), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  c.getContext('2d').drawImage(source, 0, 0, cw, ch);
  return c;
}
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
function toBox(b, w, h, tile) {
  const x0 = clamp((tile.x + b.originX) / w), y0 = clamp((tile.y + b.originY) / h);
  return { x: x0, y: y0, w: clamp((tile.x + b.originX + b.width) / w) - x0, h: clamp((tile.y + b.originY + b.height) / h) - y0 };
}
const overlap = (a, b) => {
  const i = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return i / (Math.min(a.w * a.h, b.w * b.h) || 1);
};
let part;
function facesIn(det, c, tile) {
  let input = c;
  if (tile.w !== c.width || tile.h !== c.height) {
    part ||= makeCanvas(1, 1); part.width = tile.w; part.height = tile.h;
    part.getContext('2d').drawImage(c, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h); input = part;
  }
  return det.detect(input).detections.map(d => {
    const box = toBox(d.boundingBox, c.width, c.height, tile);
    const k = (d.keypoints || []).map(p => ({ x: (tile.x + p.x * tile.w) / c.width, y: (tile.y + p.y * tile.h) / c.height }));
    return { ...box, score: d.categories[0]?.score || 0, eyes: k.length > 1 ? [(k[0].x + k[1].x) / 2, (k[0].y + k[1].y) / 2] : null,
      turn: k.length > 5 && box.w ? clamp((k[2].x - (k[4].x + k[5].x) / 2) / (box.w * .35), -1, 1) : 0 };
  });
}
export async function detect(source, { objects = false, fine = !isVideo(source) } = {}) {
  const face = await task('face'), object = objects ? await task('object') : null;
  return inLine(() => {
    const c = shrink(source, fine ? 960 : 480);
    if (!c) return { faces: [], objects: [] };
    const w = c.width, h = c.height, tiles = [{ x: 0, y: 0, w, h }];
    if (fine) { const tw = Math.round(w * .6), th = Math.round(h * .6); for (const y of [0, h - th]) for (const x of [0, w - tw]) tiles.push({ x, y, w: tw, h: th }); }
    const faces = [];
    // The whole picture comes first, so a face cut in two by a part never replaces the full one.
    for (const t of tiles) for (const f of facesIn(face, c, t)) if (f.w && f.h && !faces.some(o => overlap(o, f) > .35)) faces.push(f);
    const found = object ? object.detect(c).detections.map(d => ({ label: d.categories[0]?.categoryName || '', score: d.categories[0]?.score || 0, ...toBox(d.boundingBox, w, h, tiles[0]) })) : [];
    return { faces: faces.sort((a, b) => b.w * b.h - a.w * a.h), objects: found };
  });
}

export const loadScenes = () => task('scene');
export async function gist(source) {
  const t = await task('scene');
  return inLine(() => { const c = shrink(source, 480); return c ? t.embed(c).embeddings[0].floatEmbedding : null; });
}

// A short stroke, not a dot: on the graphics chip a single point draws nothing.
const stroke = pts => [{ brushMode: 1, point: pts.map(([x, y]) => ({ x: clamp(x, .01, .99), y: clamp(y, .01, .99) })), isCompleted: true }];
const touch = (x, y) => stroke([[-.012, -.008], [0, 0], [.012, .008]].map(([a, b]) => [x + a, y + b]));
let outlined = null;   // the picture the outline model has already looked at; the next tap on it is much quicker
export async function outline(source, points) {
  const t = await task('outline');
  return inLine(() => {
    if (outlined !== source) { const c = shrink(source, 768); if (!c) throw new Error('No picture'); t.setImage(c); outlined = source; }
    const m = t.segment(points.length > 1 ? stroke(points) : touch(...points[0])); try { return { data: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height }; } finally { m.close(); }
  });
}

let meter, lens;
function pixels(which, source, sx, sy, sw, sh, w, h) {
  w = Math.max(3, Math.round(w)); h = Math.max(3, Math.round(h));
  if (which.width !== w || which.height !== h) { which.width = w; which.height = h; }
  const g = which.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722) / 255;
  return { l: out, w, h };
}
/** How crisp the edges are compared with the contrast, so a plain but sharp picture isn't called blurry. */
function crisp({ l, w, h }) {
  let n = 0, edge = 0, sum = 0, sq = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = l[i], lap = 4 * v - l[i - 1] - l[i + 1] - l[i - w] - l[i + w];
    edge += lap * lap; sum += v; sq += v * v; n++;
  }
  const varc = sq / n - (sum / n) ** 2;
  return varc < .0006 ? null : clamp(Math.sqrt(edge / n / varc) / 1.6);
}
/** box: {x,y,w,h} as fractions, for example a face. `subject` is the brightness inside it, `sharpness` is measured there too.
 *  Sharpness guide, from the reference photos: sharp ones score .27 to .86, the same photos blurred score under .1. */
export function measure(source, box) {
  const [sw, sh] = sizeOf(source), none = { brightness: .5, contrast: 0, clippedLight: 0, clippedDark: 0, sharpness: 0, subject: null };
  if (!sw || !sh || (isVideo(source) && source.readyState < 2)) return none;
  const k = Math.min(1, 160 / Math.max(sw, sh)), p = pixels(meter ||= makeCanvas(1, 1), source, 0, 0, sw, sh, sw * k, sh * k);
  let sum = 0, sq = 0, hi = 0, lo = 0, inside = 0, count = 0;
  const b = box && { x0: box.x * p.w, y0: box.y * p.h, x1: (box.x + box.w) * p.w, y1: (box.y + box.h) * p.h };
  for (let i = 0; i < p.l.length; i++) {
    const v = p.l[i]; sum += v; sq += v * v; if (v > .985) hi++; if (v < .015) lo++;
    if (b) { const x = i % p.w, y = (i / p.w) | 0; if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) { inside += v; count++; } }
  }
  const n = p.l.length, mean = sum / n;
  // Shrinking hides blur, so sharpness looks at small samples closer to full size and keeps the crispest one.
  const area = box || { x: 0, y: 0, w: 1, h: 1 }, side = Math.min(320, sw, sh), spots = box ? [[.5, .5], [.5, .35]] : [[.5, .5], [.3, .35], [.7, .35], [.3, .7], [.7, .7]];
  let sharp = null;
  for (const [fx, fy] of isVideo(source) ? spots.slice(0, 1) : spots) {
    const x = clamp((area.x + area.w * fx) * sw - side / 2, 0, sw - side), y = clamp((area.y + area.h * fy) * sh - side / 2, 0, sh - side);
    const c = crisp(pixels(lens ||= makeCanvas(1, 1), source, x, y, side, side, 160, 160));
    if (c !== null) sharp = Math.max(sharp ?? 0, c);
  }
  return { brightness: mean, contrast: Math.sqrt(Math.max(0, sq / n - mean * mean)), clippedLight: hi / n, clippedDark: lo / n, sharpness: sharp ?? crisp(p) ?? .5, subject: count ? inside / count : null };
}
