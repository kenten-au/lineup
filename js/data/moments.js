// Occasions, in the words people use for them. Each one is a short list of shots with every choice already made:
// style (what the coach checks), guide (how it is framed) and finish (light and color for the whole set, so the photos match).
import { styleById, photoFor } from './styles.js';
export const MOMENTS = [
  { id: 'dinner', name: 'Eating out', cover: 'food-layers', did: 'took some yellow out of the lamplight and opened the shadows',
    finish: { look: 'clean', delta: { warmth: -10, shadows: 10 } },
    shots: [['food', 'layers', 'Your dish'], ['drinks', 'centre', 'The drinks'], ['table', 'centre', 'The whole table'], ['dinner', 'group', 'Everyone']] },
  { id: 'friends', name: 'With friends', cover: 'group-thirds', did: 'evened out the light and brought back quiet colors',
    finish: { look: 'clean', delta: { warmth: 4 } },
    shots: [['group', 'group', 'Everyone'], ['portrait', 'thirds', 'One person'], ['group', 'centre', 'Two together'], ['landmark', 'layers', 'Where you are']] },
  { id: 'trip', name: 'On a trip', cover: 'landscape', did: 'brought back the sky and the quiet colors',
    finish: { look: 'clean', delta: { vibrance: 8, highlights: -12 } },
    shots: [['landscape', 'thirds', 'The view'], ['landmark', 'thirds', 'You and the view'], ['street', 'leading', 'A street'], ['food', 'centre', 'Something you ate']] },
  { id: 'cooking', name: 'Cooking at home', cover: 'cooking', did: 'made it brighter and a little warmer',
    finish: { look: 'clean', delta: { exposure: 6, warmth: 6 } },
    shots: [['table', 'thirds', 'What goes in'], ['cooking', 'thirds', 'Hands at work'], ['food', 'centre', 'The result']] },
  { id: 'pet', name: 'My pet', cover: 'pet-portrait', did: 'evened out the light and sharpened the fur a little',
    finish: { look: 'clean', delta: { clarity: 6 } },
    shots: [['pet', 'portrait', 'The face'], ['pet', 'thirds', 'All of them'], ['pet', 'frame', 'In their spot']] },
  { id: 'person', name: 'Someone special', cover: 'portrait', did: 'softened the contrast and kept the skin natural',
    finish: { look: 'clean', delta: { clarity: -14, shadows: 8 } },
    shots: [['portrait', 'portrait', 'The face'], ['portrait', 'frame', 'Framed by something'], ['full-body', 'fullbody', 'Head to toe']] },
].map(m => ({ ...m, shots: m.shots.map(([style, guide, name]) => ({ style, guide, name, ref: photoFor(styleById(style), guide) })) }));
export const momentById = id => MOMENTS.find(m => m.id === id);

// The set being taken right now, so an interruption doesn't lose it.
const KEY = 'lineup.moment', LONG = 12 * 36e5;
export function runOf(id) {
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r?.id === id && Date.now() - r.at < LONG) return r; } catch { /* start fresh */ }
  return { id, at: Date.now(), photos: {}, draft: null };
}
export function keepRun(run) { try { localStorage.setItem(KEY, JSON.stringify({ ...run, at: Date.now() })); } catch { /* private mode */ } return run; }
export const endRun = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } };
/** The next shot without a photo, looking forward from `from` and then from the start. -1 when all are taken. */
export const nextShot = (m, run, from = 0) => { const n = m.shots.length; for (let i = 0; i < n; i++) { const k = (from + i) % n; if (!run.photos[k]) return k; } return -1; };
export const shotURL = (m, i) => { const s = m.shots[i]; return `#/camera/${s.style}?moment=${m.id}&step=${i}&overlay=${s.guide}`; };
/** Photo ids in the order of the list, extras last. */
export const taken = (m, run) => [...m.shots.map((_, i) => run.photos[i]), ...(run.extra || [])].filter(Boolean);
