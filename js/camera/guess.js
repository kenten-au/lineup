// What is the camera pointed at? Used by Auto detect. Pure functions: tests/guess.test.mjs runs them on what the detector really saw in the example photos.
import { PETS, THINGS } from './coach.js';

const area = o => o.w * o.h, cover = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const FOOD = new Set([...THINGS.food].filter(l => l !== 'bowl')), DRINK = new Set(['wine glass', 'cup', 'bottle']), DISH = new Set([...FOOD, ...DRINK, 'bowl', 'spoon', 'fork', 'knife']);
const INDOORS = new Set(['tv', 'laptop', 'keyboard', 'mouse', 'book', 'remote', 'cell phone']);

/** One look → the id of a kind, or null when it can't tell.
 *  see: { faces, objects, tap, sky (from skyAbove), pitch (degrees, 0 is level) | null } */
export function kindOf({ faces = [], objects = [], tap = null, sky = false, pitch = null }) {
  let seen = objects.filter(o => o.score >= .4);
  if (tap) { const at = seen.filter(o => o.label !== 'dining table' && tap.x >= o.x && tap.x <= o.x + o.w && tap.y >= o.y && tap.y <= o.y + o.h).sort((a, b) => area(a) - area(b)); if (at.length) seen = [at[0]]; }
  const of = f => seen.filter(f).sort((a, b) => area(b) - area(a));
  const people = of(o => o.label === 'person' && o.score >= .5), pet = of(o => PETS.has(o.label) && o.score >= .5 && area(o) > .03)[0], dishes = of(o => DISH.has(o.label)), table = of(o => o.label === 'dining table')[0];
  // The face finder also sees faces in arches and cameras. A real one has a person around it.
  const real = faces.filter(f => people.some(p => cover(f, p) > area(f) * .6)), who = people[0], main = dishes.filter(d => !['spoon', 'fork', 'knife'].includes(d.label));
  if (pet && (!who || area(pet) > area(who) * .7)) return 'pet';
  const crowd = people.filter(p => area(p) > area(who) * .3);
  if (real.length > 1 || (crowd.length > 1 && who.h > .4)) return main.length && (table || main.length > 1) ? 'dinner' : crowd.length > 1 || real.length > 1 ? 'group' : 'portrait';
  if (real.length) return real[0].h > .13 ? 'portrait' : who.h > .6 && who.w < .6 ? 'full-body' : 'landmark';
  const down = pitch !== null && pitch < -55, sided = d => area(d) < .2 && Math.abs(d.x + d.w / 2 - .5) > .2;
  if (main.length > (table && down ? 1 : 2) && (!who || area(who) < .5)) return 'table';
  if (main.length && (!who || area(main[0]) > area(who) * .6)) 
    // A bottle or a glass at the side of a laid table stands next to the food.
    return DRINK.has(main[0].label) && !(table && sided(main[0])) && !main.some(d => !DRINK.has(d.label) && area(d) > area(main[0]) * .5) ? 'drinks' : 'food';
  if (who) return who.h > .6 ? (who.w < .5 ? 'full-body' : null) : who.h > .1 && who.w < .6 ? 'landmark' : null;
  if (table && table.score >= .5 && !seen.some(o => INDOORS.has(o.label))) return 'food';   // plates have no name of their own, only the table under them
  if (sky && !objects.length && (pitch === null || pitch > -25)) return 'landscape';
  return null;
}

/** Sky above land: the top is bright, smooth and not warm, and what is below is darker and has detail. d: RGBA of a small picture, sides divisible by 4.
 *  Blocks of 4 by 4 are averaged first: a camera picture made small in one go is too grainy to tell sky from leaves. */
export function skyAbove(big, bw, bh) {
  const w = bw >> 2, h = bh >> 2, d = new Float32Array(w * h * 4);
  for (let y = 0; y < h * 4; y++) for (let x = 0; x < w * 4; x++) for (let c = 0; c < 3; c++) d[((y >> 2) * w + (x >> 2)) * 4 + c] += big[(y * bw + x) * 4 + c] / 16;
  const l = i => (d[i * 4] * .2126 + d[i * 4 + 1] * .7152 + d[i * 4 + 2] * .0722) / 255, part = (y0, y1) => {
    let sum = 0, rough = 0, warm = 0, n = 0, m = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) { const i = y * w + x; sum += l(i); warm += (d[i * 4] - d[i * 4 + 2]) / 255; n++; if (x) { rough += Math.abs(l(i) - l(i - 1)); m++; } }
    return { mean: sum / n, rough: rough / m, warm: warm / n };
  };
  const top = part(0, Math.round(h * .22)), low = part(h >> 1, h);
  return top.mean > .42 && top.mean - low.mean > .12 && top.rough < .035 && top.warm < .06 && low.rough > .025 && low.warm < .2;   // a wooden table under a pale wall is warmer than land
}

/** Calm on purpose: a kind has to be seen several times, and what was found stays for a while when it slips out of view. */
export function createGuess() {
  let now = null, since = -Infinity, looks = [];
  return {
    get kind() { return now; },
    reset() { now = null; since = -Infinity; looks = []; },
    /** → the kind in use: an id or null. */
    update(see, t) {
      const k = kindOf(see); looks.push(k); if (looks.length > 7) looks.shift();
      if (k === now) return now;
      const votes = looks.slice(k === null || k === 'landscape' ? -7 : now ? -6 : -4).filter(v => v === k).length, need = k === null || k === 'landscape' ? 7 : now ? 5 : 3;
      if (votes >= need && t - since > (k === null ? 3500 : now ? 1800 : 0)) { now = k; since = t; }
      return now;
    },
  };
}
