// After-shot feedback, worked out on the device. measureFacts() looks at pixels, judge() decides what to say.
import { scaledWithSize, makeCanvas, context } from '../images.js';
import { styleById } from '../data/styles.js';
import { THINGS } from '../camera/coach.js';
import { shrink, FULL } from './geometry.js';

const PETS = ['cat', 'dog', 'bird', 'horse', 'sheep', 'cow', 'bear'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Took too long')), ms))]);

export async function critique(blob, styleId) {
  const style = styleById(styleId) || null;
  const { canvas, w, h } = await scaledWithSize(blob, 1024);
  const facts = await measureFacts(canvas, await look(canvas, style), style);
  canvas.width = canvas.height = 0;
  Object.assign(facts, { w, h });
  return { ...judge(facts, style), facts };
}

async function look(canvas, style) {
  const target = style?.coach.target;
  if (target === 'none') return null;
  const objects = target !== 'face' && target !== 'people';
  try {
    const v = await import('../vision.js');
    await wait(v.loadVision({ objects }), 20000);
    return await wait(Promise.resolve(v.detect(canvas, { objects })), 10000);
  } catch (e) { console.info('Feedback without subject detection:', e.message); return null; }
}

/* ---------- Facts ---------- */
export function measureFacts(canvas, seen, style) {
  const W = canvas.width, H = canvas.height, L = luma(canvas);
  const faces = (seen?.faces || []).filter(f => f.score === undefined || f.score >= .5);
  const { subject, kind } = pickSubject(faces, seen?.objects || [], style);
  const face = faces.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
  const all = tone(L, W, H);
  const lit = face || subject;
  return {
    w: W, h: H, brightness: all.mean, clippedLight: all.light, clippedDark: all.dark, contrast: all.contrast,
    looked: !!seen, faces: faces.length, faceBoxes: faces, face, subject, kind,
    subjectBrightness: lit ? tone(L, W, H, lit).mean : null,
    surroundings: lit ? tone(L, W, H, null, lit).mean : null,
    focus: subject ? focus(L, W, H, subject) : null,
    ...horizon(canvas),
  };
}
function pickSubject(faces, objects, style) {
  const t = style?.coach.target;
  const big = (a, b) => b.w * b.h * (b.score ?? 1) - a.w * a.h * (a.score ?? 1);
  const best = list => list.filter(o => o.score === undefined || o.score >= .45).sort(big)[0] || null;
  const people = objects.filter(o => o.label === 'person');
  if (t === 'person') return { subject: best(people), kind: 'person' };
  if (t === 'pet') return { subject: best(objects.filter(o => PETS.includes(o.label))), kind: 'pet' };
  if (t === 'object') return { subject: best(objects.filter(o => style.coach.things ? THINGS[style.coach.things].has(o.label) : o.label !== 'person' && o.label !== 'dining table')), kind: 'object' };
  if (t === 'people') {
    if (!faces.length) return { subject: null, kind: 'people' };
    const x = Math.min(...faces.map(f => f.x)), y = Math.min(...faces.map(f => f.y));
    return { subject: { x, y, w: Math.max(...faces.map(f => f.x + f.w)) - x, h: Math.max(...faces.map(f => f.y + f.h)) - y }, kind: 'people' };
  }
  if (t === 'none') return { subject: null, kind: null };
  if (faces.length || t === 'face') return { subject: faces.slice().sort(big)[0] || null, kind: 'face' };
  const o = best(objects.filter(x => x.label !== 'dining table'));
  return { subject: o, kind: o ? (o.label === 'person' ? 'person' : PETS.includes(o.label) ? 'pet' : 'object') : null };
}
function luma(canvas) {
  const d = context(canvas).getImageData(0, 0, canvas.width, canvas.height).data, L = new Float32Array(canvas.width * canvas.height);
  for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = (d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114) / 255;
  return L;
}
function tone(L, W, H, box, except) {
  const px = b => [clamp(b.x, 0, 1) * W, clamp(b.y, 0, 1) * H, clamp(b.x + b.w, 0, 1) * W, clamp(b.y + b.h, 0, 1) * H].map(Math.round);
  const [x0, y0, x1, y1] = box ? px(box) : [0, 0, W, H], no = except && px(except);
  let n = 0, sum = 0, sq = 0, light = 0, dark = 0;
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
    if (no && x >= no[0] && x < no[2] && y >= no[1] && y < no[3]) continue;
    const v = L[y * W + x]; n++; sum += v; sq += v * v; if (v > .985) light++; if (v < .015) dark++;
  }
  n ||= 1; const mean = sum / n;
  return { mean, contrast: Math.sqrt(Math.max(0, sq / n - mean * mean)), light: light / n, dark: dark / n };
}
/** How crisp edges are on the subject compared with the crispest areas elsewhere. Null when there is too little texture to tell. */
function focus(L, W, H, box) {
  const N = 14, tw = W / N, th = H / N, on = [], off = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    let lap = 0, grad = 0, n = 0, all = 0;
    for (let y = Math.max(1, Math.ceil(r * th)); y < Math.min(H - 1, (r + 1) * th); y++) for (let x = Math.max(1, Math.ceil(c * tw)); x < Math.min(W - 1, (c + 1) * tw); x++) {
      const i = y * W + x, gx = L[i + 1] - L[i - 1], gy = L[i + W] - L[i - W], g = gx * gx + gy * gy; all++;
      if (g < .006) continue;
      const l = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W]; lap += l * l; grad += g; n++;
    }
    if (n < all * .02) continue;
    const cx = (c + .5) / N, cy = (r + .5) / N, m = .02;
    if (cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h) on.push(lap / grad);
    else if (cx < box.x - m || cx > box.x + box.w + m || cy < box.y - m || cy > box.y + box.h + m) off.push(lap / grad);
  }
  if (on.length < 2 || off.length < 4) return null;
  const top = a => { a.sort((x, y) => y - x); return a[Math.floor(a.length * .15)]; };
  return top(on) / (top(off) || 1e-6);
}
/** One long, straight, nearly level edge with the same side bright all along. tilt > 0 means it drops to the right. */
function horizon(canvas) {
  const W = 360, H = Math.max(60, Math.round(360 * canvas.height / canvas.width)), small = makeCanvas(W, H);
  context(small).drawImage(canvas, 0, 0, W, H);
  const L = luma(small), pts = [], none = { tilt: null, tiltConfidence: 0 };
  const g = (x, y) => (L[(y + 1) * W + x] + L[(y + 2) * W + x] - L[(y - 1) * W + x] - L[(y - 2) * W + x]) / 2;
  for (let x = 1; x < W - 1; x++) for (let y = Math.round(H * .06); y < H * .94; y++) {
    const v = g(x, y), a = Math.abs(v);
    if (a < .07 || a < Math.abs(g(x, y - 1)) || a <= Math.abs(g(x, y + 1)) || Math.abs(L[y * W + x + 1] - L[y * W + x - 1]) > a * .6) continue;
    pts.push([x, y, v > 0 ? 1 : 0]);
  }
  if (pts.length < W * .4) return none;
  const runs = [];
  for (let a = -12; a <= 12; a += .25) {
    const t = Math.tan(a * Math.PI / 180), off = 90, bins = [new Uint16Array(H + 180), new Uint16Array(H + 180)];
    for (const [x, y, s] of pts) bins[s][Math.round(y - (x - W / 2) * t) + off]++;
    let best = 0, at = 0, side = 0;
    for (const s of [0, 1]) for (let i = 1; i < bins[s].length - 1; i++) { const n = bins[s][i - 1] + bins[s][i] + bins[s][i + 1]; if (n > best) { best = n; at = i - off; side = s; } }
    runs.push({ a, best, at, side, t });
  }
  const top = runs.reduce((p, r) => r.best > p.best ? r : p), rival = Math.max(0, ...runs.filter(r => Math.abs(r.a - top.a) >= 3).map(r => r.best));
  const near = pts.filter(([x, y, s]) => s === top.side && Math.abs(y - (x - W / 2) * top.t - top.at) <= 2.5);
  const cover = new Set(near.map(p => p[0])).size / W;
  if (cover < .62 || rival > top.best * .78) return none;
  const n = near.length, mx = near.reduce((s, p) => s + p[0], 0) / n, my = near.reduce((s, p) => s + p[1], 0) / n;
  const slope = near.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / near.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return { tilt: Math.round(Math.atan(slope) * 1800 / Math.PI) / 10, tiltConfidence: Math.round(cover * 100) / 100 };
}

/* ---------- Decision: pure, tested in tests/critique.test.mjs ---------- */
const ANY = { target: null, place: 'either', pitch: 'any', light: 'scene' };
export function judge(f, style) {
  const c = style?.coach || ANY, s = f.subject, good = [], next = [];
  const who = { face: 'the face', person: 'the person', people: 'the group', pet: 'the animal', object: 'the subject' }[f.kind] || 'the subject';
  const them = f.kind === 'object' ? 'it' : f.kind === 'pet' ? 'the animal' : 'them';
  const say = (rank, key, text) => next.push({ rank, key, text }), praise = (rank, headline, text) => good.push({ rank, headline, text });
  const night = c.light === 'night' || c.light === 'drama', eyes = f.face?.eyes || null;
  const tiltKnown = f.tilt !== null && f.tilt !== undefined && f.tiltConfidence >= (c.strictLevel || c.pitch === 'level' ? .62 : .8);
  // A real horizon is found nearly edge to edge. Shorter lines can be shadows or perspective, so they need a clearer slope.
  const crooked = tiltKnown && Math.abs(f.tilt) >= (f.tiltConfidence >= .95 ? 1.2 : 2) && Math.abs(f.tilt) <= 9;

  // Light
  const litBox = f.subjectBrightness !== null && f.subjectBrightness !== undefined;
  const gap = litBox ? f.surroundings - f.subjectBrightness : 0;
  const human = !!f.face || ['person', 'people'].includes(f.kind);
  if (litBox && !night && f.subjectBrightness < .3 && gap > .18)
    say(95, 'light', human ? 'Unless you wanted a silhouette, turn them so the brightest light falls on the face, because the background is much brighter than they are.' : `Unless you wanted a silhouette, move so the light comes from behind you, because the background is much brighter than ${who}.`);
  else if (!night && f.brightness < .17 && f.contrast < .12) // dark with bright parts is a choice, dark all over is not
     say(60, 'dark', 'If you didn\'t mean it to be this dark, move closer to a window or a lamp, because the phone adds grain in low light.');
  else if (!night && f.clippedLight > .12) say(55, 'bright', 'Try an angle with less bright sky or lamp in the frame, because the brightest areas have turned plain white and can\'t be brought back.');
  if (c.light === 'drama') {
    if (f.clippedLight > .06) say(80, 'bright', 'Slide the brightness down a little before you shoot, because the brightest part has turned plain white.');
    else if (f.brightness < .5 && f.contrast > .15) praise(85, 'The light leads the eye', 'One part is bright and the rest is quiet, so people know where to look.');
  }
  if (f.face && f.subjectBrightness >= .38 && f.subjectBrightness <= .82 && gap < .12) praise(c.light === 'face' ? 90 : 60, 'Good light on the face', 'The face is as bright as the scene around it, so people look there first.');

  // Focus: only ever compared with the rest of the same photo
  if (f.focus !== null && f.focus !== undefined) {
    if (f.focus < .4) say(90, 'focus', `Hold still and move back a little before you shoot, because the background looks sharper than ${who}.`);
    else if (f.focus > 1.35) praise(85, 'Sharp where it counts', `${who[0].toUpperCase() + who.slice(1)} is sharper than the background, so the eye goes straight there.`);
  }

  if (s) {
    const cx = s.x + s.w / 2, edge = .012;
    const cut = { left: s.x < edge, right: s.x + s.w > 1 - edge, top: s.y < edge, bottom: s.y + s.h > 1 - edge };
    const small = f.kind === 'people' ? Math.max(...(f.faceBoxes || []).map(b => b.h), 0) || s.h : s.h;
    const size = c.size && c.target ? c.size : null;
    // Edges
    if (c.inside && (cut.left || cut.right || cut.top || cut.bottom)) {
      if (f.kind === 'person') say(88, 'edge', cut.bottom ? 'Step back until there is floor under the shoes, because cut-off feet make the photo look like an accident.' : 'Step back until there is a gap all around them, because part of the body touches the edge.');
      else if (f.kind === 'people') say(88, 'edge', 'Step back until there is space on both sides, because phone lenses stretch faces at the edge.');
      else say(80, 'edge', 'Move back a little so all of it is inside, because part of it touches the edge.');
    } else if (f.kind === 'face' && cut.top) say(82, 'edge', 'Tilt the phone up slightly, because the top of the head touches the edge.');
    else if (f.kind === 'pet' && (cut.left || cut.right)) say(58, 'edge', 'Leave a little space around the animal, because part of it touches the side.');
    else if (c.inside) praise(80, 'Everything is in', f.kind === 'person' ? 'There is a gap above the head and below the feet, so the whole outfit can be seen.' : f.kind === 'people' ? 'Every face is away from the edges, so nobody gets stretched.' : 'It sits fully inside the frame, so its shape is easy to read.');
    // Size
    // Things are often found without their toppings, stems or plates, so be slower to call them small.
    const thing = ['object', 'pet'].includes(f.kind), seenSize = thing ? Math.max(small, s.w) : small;
    if (size && seenSize < size[0] * (thing ? .6 : .75)) say(70, 'small', f.kind === 'face' ? 'Step closer or use 2x zoom, because the face is small and the eyes should do the work.' : `Move closer, because ${who} ${f.kind === 'people' ? 'looks' : 'is'} small and has to compete with everything around ${them === 'it' ? 'it' : 'them'}.`);
    else if (size && small > size[1] * 1.2 && !next.some(n => n.key === 'edge')) say(50, 'large', f.kind === 'face' ? 'Take a step back and zoom in instead, because a phone very close to a face makes the nose look bigger.' : `Step back a little, because ${who} fills the frame and has no space around ${them === 'it' ? 'it' : 'them'}.`);
    else if (size && small >= size[0] && small <= size[1]) praise(55, 'A good size in the frame', `${who[0].toUpperCase() + who.slice(1)} fills enough of the frame to be the clear subject.`);
    // Place. A centred subject is only a problem when the style wants the other side free.
    if (c.place === 'side') {
      if (Math.abs(cx - .5) < .09) say(65, 'place', 'Put them on the left or right line, because in the middle they hide the view behind them.');
      else if (Math.abs(cx - .5) < .3) praise(75, 'Room for the view', 'They stand to one side, so the place behind them can be seen too.');
    } else if (c.place === 'centre' && c.target && f.kind !== 'people' && Math.abs(cx - .5) > .16) say(45, 'place', `Move ${f.kind === 'person' ? 'the phone so they stand' : 'so it sits'} in the middle, because this kind of shot looks calmest with even space on both sides.`);
    else if (c.place === 'thirds' && Math.min(Math.abs(cx - 1 / 3), Math.abs(cx - 2 / 3)) < .06) praise(50, 'Well placed', 'The face is close to a side line, which leaves the rest of the frame open.');
  }
  // Eyes on the upper line, and room to look into
  if (eyes && f.faces === 1) {
    const [ex, ey] = eyes;
    if (c.eyeLine) {
      if (Math.abs(ey - c.eyeLine) <= .07) praise(88, 'Eyes in the right place', 'The eyes sit about a third of the way down, which is where people look first.');
      else if (ey > .5) say(62, 'eyes', 'Tilt the phone down until the eyes are on the upper line, because there is a lot of empty space above the head.');
    }
    const turned = (ex - (f.face.x + f.face.w / 2)) / f.face.w, ahead = turned > 0 ? 1 - ex : ex;
    if (Math.abs(turned) > .15 && ahead < .36) say(48, 'room', `Leave more space on the ${turned > 0 ? 'right' : 'left'}, because that seems to be the way they are looking.`);
  }
  // Level
  if (crooked) say(c.strictLevel ? 85 : 57, 'level', `Turn the phone slightly ${f.tilt > 0 ? 'clockwise' : 'anticlockwise'} before you shoot, because the long line across the photo drops to the ${f.tilt > 0 ? 'right' : 'left'}.`);
  else if (tiltKnown && Math.abs(f.tilt) <= .7) praise(c.strictLevel ? 92 : 58, 'Nice and level', 'The long line across the photo is straight, so the scene feels steady.');
  // Tone
  if (f.clippedLight < .01 && f.clippedDark < .04 && f.contrast > .1 && f.brightness > .25) praise(30, 'Detail everywhere', 'Bright and dark areas both kept their detail, so there is room to edit it later.');
  if (c.light === 'night' && f.clippedLight < .03 && f.brightness < .45) praise(52, 'It still feels like night', 'The dark stayed dark and the lights kept their colour.');

  good.sort((a, b) => b.rank - a.rank); next.sort((a, b) => b.rank - a.rank);
  const chosen = next.slice(0, 2), keys = chosen.map(n => n.key);
  return {
    headline: good[0]?.headline || (chosen.length ? 'One more try could help' : 'Nothing stands out to fix'),
    good: good.slice(0, 1).map(x => x.text), next: chosen.map(x => x.text),
    crop: suggestCrop(f, c, crooked, next.map(n => n.key)),
    note: c.target && c.target !== 'none' && !s ? 'Lineup couldn\'t tell what the subject is, so this only covers light and level.' : null, keys,
  };
}
function suggestCrop(f, c, crooked, keys) {
  if (crooked) {
    const r = shrink(FULL, -f.tilt, f.w, f.h), s = f.subject;
    if (!s || (s.x >= r.x && s.y >= r.y && s.x + s.w <= r.x + r.w && s.y + s.h <= r.y + r.h)) return { ...r, angle: -f.tilt, reason: 'Straightens the long line across the photo.' };
    return null;
  }
  const s = f.subject;
  if (!s || f.kind === 'people' || !c.size || !(keys.includes('small') || keys.includes('eyes')) || keys.includes('edge') || keys.includes('focus')) return null;
  // Tighter, same shape. Never throw away more than half of each side, and keep enough pixels for a post.
  const want = keys.includes('small') ? s.h / (c.size[0] * 1.15) : .8, k = clamp(Math.max(want, s.w * 1.25, s.h * 1.25), .5, 1);
  if (k > .92 || Math.min(f.w, f.h) * k < 1080) return null;
  const eyes = f.kind === 'face' && f.face?.eyes, cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const across = c.place === 'side' ? (cx < .5 ? 1 / 3 : 2 / 3) : c.place === 'centre' ? .5 : clamp(cx, 1 / 3, 2 / 3);
  const x = clamp((eyes ? eyes[0] : cx) - k * across, 0, 1 - k), y = clamp(eyes ? eyes[1] - k / 3 : cy - k / 2, 0, 1 - k);
  if (s.x < x || s.y < y || s.x + s.w > x + k || s.y + s.h > y + k) return null;
  return { x, y, w: k, h: k, reason: keys.includes('small') ? 'Closer in, so the subject is easier to see.' : 'Less empty space above the head.' };
}
