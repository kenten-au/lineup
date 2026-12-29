// Turns a set of photos into whole posts. Pure: no DOM.
import { MAX_SLIDES, COLLAGE_COUNT, RATIOS, makeSection, orientation, ratioOf, cropLoss, slideCount, takes, layoutsFor } from './templates.js';

/** The best layout for 1 to 20 photos on one slide: the one that hides least. */
export function bestLayout(photos, ratio) {
  const n = photos.length; if (n === 1) return 'single'; if (n === 20) return 'contact20'; if (n === 9) return 'contact9';
  const R = RATIOS[ratio].h / RATIOS[ratio].w, byId = Object.fromEntries(photos.map(p => [p.id, p]));
  const loss = id => { const s = makeSection(id, photos, ratio); return s.cells.reduce((t, c) => t + cropLoss(ratioOf(byId[c.photo]), c.w / (c.h * R)), 0) / n; };
  let best = 'rows', low = loss('rows') + (n <= 6 ? .08 : 0);
  if (n <= 6) for (const id of layoutsFor(n)) { if (['rows', 'stack3', 'polaroid', 'film', 'cols3', 'strip', 'center5'].includes(id)) continue; const l = loss(id); if (l < low) { low = l; best = id; } }
  return best;
}
const pack = (photos, ratio) => makeSection(bestLayout(photos, ratio), photos, ratio);
const chunks = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
export const slideRange = n => ({ min: Math.max(1, Math.ceil(n / 20)), max: Math.min(MAX_SLIDES, Math.max(1, n)) });
/** How many photos go on each slide: a full first photo, then a changing rhythm, and a quiet last slide. */
export function spread(n, slides) {
  const { min, max } = slideRange(n), s = Math.min(max, Math.max(min, slides)), counts = Array(s).fill(1), W = [4, 2, 9, 3, 1, 6, 2, 4];
  const fixed = i => s > 1 && (i === 0 || (s > 3 && i === s - 1));
  const cap = i => 20, open = counts.map((_, i) => i).filter(i => !fixed(i));
  let left = n - s; const room = open.length * 19, pool = left > room ? counts.map((_, i) => i) : open;
  while (left > 0) { let pick = -1, need = Infinity; for (const i of pool) { if (counts[i] >= cap(i)) continue; const v = counts[i] / W[i % W.length]; if (v < need) { need = v; pick = i; } } counts[pick]++; left--; }
  return counts;
}
/** Mix layouts over a chosen number of slides, in the order given. */
export function mix(photos, slides, ratio = '4:5') { let at = 0; return spread(photos.length, slides).map(c => pack(photos.slice(at, at += c), ratio)); }
/** A calm number of slides for this many photos. */
export const goodSlides = n => { const { min, max } = slideRange(n); return Math.max(min, Math.min(max, n <= 4 ? n : Math.round(2 + Math.sqrt(n) * 1.05))); };

export const POSTS = {
  mix: { name: 'Mixed story', make: (p, r, s) => mix(p, s || goodSlides(p.length), r) },
  each: { name: 'One per slide', make: (p, r) => p.map(x => makeSection('single', [x], r)) },
  matte: { name: 'Matte', make: (p, r) => p.map(x => makeSection('matte', [x], r)) },
  hero: { name: 'Hero, then details', make: (p, r) => [makeSection('single', [p[0]], r), ...chunks(p.slice(1), 4).map(c => c.length === 4 ? makeSection('grid4', c, r) : pack(c, r))] },
  collage: { name: 'Seamless collage', make: (p, r) => { const s = [6, 5, 4, 3, 2].find(k => COLLAGE_COUNT[k] <= p.length); if (!s) return []; const n = COLLAGE_COUNT[s], rest = p.slice(n); return [makeSection('collage', p.slice(0, n), r), ...(rest.length ? mix(rest, Math.ceil(rest.length / 6), r) : [])]; } },
  pano: { name: 'Panorama', make: (p, r) => { const w = p.reduce((a, b) => ratioOf(b) > ratioOf(a) ? b : a), one = RATIOS[r].w / RATIOS[r].h; return [makeSection('pano', [w], r, { slides: Math.min(5, Math.max(2, Math.round(ratioOf(w) / one))) }), ...p.filter(x => x !== w).map(x => makeSection('single', [x], r))]; } },
  grid: { name: 'Tidy grid', make: (p, r) => chunks(p, p.length <= 6 ? 6 : 4).map(c => pack(c, r)) },
  contact9: { name: 'Contact sheets', make: (p, r) => chunks(p, 9).map(c => pack(c, r)) },
  contact20: { name: 'Big contact sheets', make: (p, r) => chunks(p, 20).map(c => pack(c, r)) },
  magazine: { name: 'Magazine', make: (p, r) => chunks(p, 4).map(c => c.length === 4 ? makeSection('magazine', c, r) : pack(c, r)) },
  strip: { name: 'Big, then a strip', make: (p, r) => chunks(p, p.length === 6 ? 6 : 5).map(c => takes('strip', c.length) ? makeSection('strip', c, r) : pack(c, r)) },
  film: { name: 'Film strip', make: (p, r) => p.length < 4 ? [] : [makeSection('film', p.slice(0, 16), r, { keep: true }), ...(p.length > 16 ? mix(p.slice(16), Math.ceil((p.length - 16) / 9), r) : [])] },
  polaroid: { name: 'Polaroid scrapbook', make: (p, r) => chunks(p, 5).map(c => c.length >= 3 ? makeSection('polaroid', c, r) : pack(c, r)) },
  stack3: { name: 'Landscape stack', make: (p, r) => chunks(p, 3).map(c => c.length === 3 ? makeSection('stack3', c, r) : pack(c, r)) },
  marked: { name: 'Contact sheet and the pick', make: (p, r) => { if (p.length < 12) return []; const sheet = makeSection('marked', p.slice(0, 12), r, { keep: true }); return [sheet, makeSection('single', [p.find(x => x.id === sheet.cells[sheet.mark].photo)], r), ...(p.length > 12 ? mix(p.slice(12), Math.ceil((p.length - 12) / 6), r) : [])]; } },
  story: { name: 'Story collage', ratio: '9:16', make: (p, r) => { const k = Math.ceil(p.length / 6), out = []; let at = 0; for (let i = 0; i < k; i++) { const c = p.slice(at, at += Math.ceil((p.length - at) / (k - i))); out.push(pack(c, r)); } return out; } },
  split: { name: 'Profile split', ratio: '3:4', mode: 'split', make: (p, r) => [makeSection('pano', [p.reduce((a, b) => ratioOf(b) > ratioOf(a) ? b : a)], r, { slides: 3 })] },
};
/** Returns { ratio, mode, sections } or null when the photos do not suit it or it would pass 20 slides. */
export function compose(id, photos, ratio = '4:5', slides) {
  const P = POSTS[id]; if (!P || !photos.length) return null;
  const r = P.ratio || (ratio === '9:16' && id !== 'mix' ? '4:5' : ratio), sections = P.make(photos, r, slides), doc = { ratio: r, mode: P.mode || 'post', sections };
  return !sections.length || slideCount(doc) > MAX_SLIDES ? null : doc;
}
/** Ranked ideas for these photos, each with a plain reason. */
export function suggest(photos, { limit = 12 } = {}) {
  const n = photos.length; if (!n) return [];
  const wide = photos.filter(p => orientation(p) === 'wide').length, tall = photos.filter(p => orientation(p) === 'tall').length, most = Math.max(...photos.map(ratioOf)), mixed = wide > 0 && tall > 0;
  const all = wide === n ? 'wide' : tall === n ? 'tall' : '';
  const c = [
    n >= 5 && ['mix', n > 9 ? 100 : 74, `All ${n} photos in ${goodSlides(n)} slides: one full photo first, then smaller sets.`],
    ['each', n === 1 ? 90 : n <= 6 ? 80 : n <= 10 ? 60 : 25, n === 1 ? 'One photo, as large as it can be.' : `${all === 'tall' ? 'Your photos are all tall, so they fill the screen.' : 'Every photo gets a full slide.'} Good when each one is strong.`],
    ['matte', mixed ? 85 : 45, mixed ? 'You have tall and wide photos. Nothing gets cropped here.' : 'Shows the whole photo with a calm border.'],
    n >= 5 && ['hero', 78, 'Your first photo stops people. The rest sit four to a slide.'],
    n >= 7 && ['collage', 88, 'Photos run over the slide edges, so people keep swiping.'],
    most >= 1.45 && ['pano', most > 1.9 ? 95 : 55, 'Your widest photo runs over several slides, one swipe at a time.'],
    n >= 2 && n <= 12 && ['grid', n <= 6 ? 76 : 50, n <= 6 ? `All ${n} photos in one slide, placed so little is cropped.` : 'Four to a slide, placed so little is cropped.'],
    n >= 9 && ['contact9', n % 9 === 0 ? 82 : 58, 'Nine small photos per slide, like prints on a light table.'],
    n >= 20 && ['contact20', 72, `Twenty per slide. All ${n} photos fit in ${Math.ceil(n / 20)} slides.`],
    n >= 4 && ['magazine', wide ? 66 : 40, 'One wide photo leads and three small ones support it.'],
    n >= 5 && ['strip', 64, 'One big moment, with what happened around it in a strip below.'],
    n >= 4 && ['film', n <= 10 ? 70 : 48, 'Your photos in the order you took them, on one long strip of film.'],
    n >= 3 && ['polaroid', n <= 5 ? 68 : 38, 'Loose prints on a table. Good for friends and days out.'],
    wide >= 3 && ['stack3', wide / n > .7 ? 84 : 36, 'Your wide photos stay wide, three to a slide.'],
    n >= 12 && ['marked', 86, 'Shows what you shot, circles your pick, then reveals it full size.'],
    ['story', n >= 2 && n <= 6 ? 56 : 30, n <= 6 ? 'Fills a story screen. You control the spacing.' : 'Up to six photos on each story screen.'],
    most >= 1.7 && ['split', 34, 'Adds 3 posts to your followers\' feeds. Together they make one wide picture on your profile.'],
  ].filter(Boolean);
  return c.sort((a, b) => b[1] - a[1]).map(([id, score, why]) => { const doc = compose(id, photos); return doc && { id, title: POSTS[id].name, why, score, doc }; }).filter(Boolean).slice(0, limit);
}
/** An order for beginners, with the reason for each place. Uses only facts we have: favourites, shape and time. */
export function orderHelp(photos) {
  const left = photos.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)), out = [];
  const take = (i, role, why) => { if (i >= 0 && left.length) out.push({ photo: left.splice(i, 1)[0], role, why }); };
  if (!left.length) return out;
  const fav = left.findIndex(p => p.favorite);
  if (fav >= 0) take(fav, 'Strongest photo', 'You marked it as a favorite. The first photo decides if people stop.');
  else { const i = left.findIndex(p => p.id === photos[0].id); take(i, 'Strongest photo', 'You put it first. Change it if another photo stops you sooner.'); }
  if (left.length > 1) { let w = 0; left.forEach((p, i) => { if (ratioOf(p) > ratioOf(left[w])) w = i; }); if (orientation(left[w]) === 'wide') take(w, 'Wide scene', 'Your widest photo shows where you were. Slide 2 also works as a second cover.'); }
  const last = left.length > 2 ? left.pop() : null, n = left.length;
  left.splice(0).forEach((photo, i) => out.push({ photo, ...(i < n / 3 ? { role: 'People', why: 'Early on, people want to see who was there. In the order you took them.' } : i < n - 1 || n < 3 ? { role: 'Details', why: 'Small things add texture in the middle.' } : { role: 'A surprise', why: 'Something different here keeps people swiping.' }) }));
  if (last) out.push({ photo: last, role: 'Quiet closer', why: 'The last photo you took ends the story gently.' });
  return out;
}
