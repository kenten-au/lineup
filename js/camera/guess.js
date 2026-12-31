// What is the camera pointed at? Used by Auto detect. Pure functions: tests/guess.test.mjs runs them on what the detector really saw in the example photos.
import { PETS, THINGS } from './coach.js'; import { SCENES } from './scene-weights.js';

const area = o => o.w * o.h, cover = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const FOOD = new Set([...THINGS.food].filter(l => l !== 'bowl')), DRINK = new Set(['wine glass', 'cup', 'bottle']), DISH = new Set([...FOOD, ...DRINK, 'bowl', 'spoon', 'fork', 'knife']);
const INDOORS = new Set(['chair', 'couch', 'bed', 'refrigerator', 'oven', 'microwave', 'sink', 'toilet', 'tv', 'laptop', 'keyboard', 'mouse', 'book', 'remote', 'cell phone']);

/** One look → the id of a kind, or null when it can't tell.
 *  see: { faces, objects, tap, scene (from sceneOf), pitch (degrees, 0 is level) | null, bright (0 to 1) | null } */
export function kindOf({ faces = [], objects = [], tap = null, scene = null, pitch = null, bright = null }) {
  if (scene === 'night' && bright > .55) scene = null;
  let seen = objects.filter(o => o.score >= .4);
  if (tap) { const at = seen.filter(o => o.label !== 'dining table' && tap.x >= o.x && tap.x <= o.x + o.w && tap.y >= o.y && tap.y <= o.y + o.h).sort((a, b) => area(a) - area(b)); if (at.length) seen = [at[0]]; }
  const of = f => seen.filter(f).sort((a, b) => area(b) - area(a));
  const people = of(o => o.label === 'person' && o.score >= .5), pet = of(o => PETS.has(o.label) && o.score >= (scene === 'closeup' ? .7 : .5) && area(o) > .03)[0], dishes = of(o => DISH.has(o.label)), table = of(o => o.label === 'dining table')[0];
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
  // Passers-by don't make a street at night or a house front a picture of a person.
  if (who && who.h < .25 && (scene === 'night' || scene === 'architecture')) return scene;
  if (who && who.h <= .1 && scene) return scene;
  if (who) return who.h > .6 ? (who.w < .5 ? 'full-body' : scene) : who.h > .1 && who.w < .6 ? 'landmark' : scene;   // someone who fills the picture without a face is often no person at all
  if (table && table.score >= .5 && !seen.some(o => INDOORS.has(o.label))) return 'food';   // plates have no name of their own, only the table under them
  // A room is not a building or a view, and neither is what lies on a desk.
  if ((scene === 'architecture' || scene === 'landscape') && (seen.some(o => o.score >= .55 && INDOORS.has(o.label)) || (pitch !== null && pitch < -45))) return null;
  return scene;
}

const weights = Object.entries(SCENES).map(([id, { scale, base, w }]) => { const b = atob(w); return { id, base, w: Float32Array.from(b, c => (c.charCodeAt(0) << 24 >> 24) * scale) }; });
/** The gist of a picture (vision.js) → the kind of place or scene it is most like, or null. */
export function sceneOf(gist) {
  let best = null, top = 0;
  if (gist) for (const { id, base, w } of weights) { let v = base; for (let i = 0; i < w.length; i++) v += w[i] * gist[i]; if (v > top) { top = v; best = id; } }
  return best;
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
      const votes = looks.slice(k === null ? -7 : now ? -6 : k in SCENES ? -5 : -4).filter(v => v === k).length, need = k === null ? 7 : now ? 5 : k in SCENES ? 4 : 3;
      if (votes >= need && t - since > (k === null ? 3500 : now ? 1800 : 0)) { now = k; since = t; }
      return now;
    },
  };
}
