// Preferences live in localStorage. Photos live in IndexedDB (store.js).
const KEY = 'lineup.settings';
export const DEFAULTS = {
  welcomed: false,
  motionNo: false,         // motion was refused, so the opening screen doesn't ask for it again
  kindAsked: false,        // the camera has asked once what kind of picture it is for
  kindTapped: false,       // someone found the button for it at the top of the camera, so it needn't pulse any more
  goal: 'mine',            // where Lineup opens on a phone: 'posts' = Create, anything else = the camera
  auto: false,             // take the photo when it is lined up and still
  coachLive: true,         // arrows and signs on the picture while framing
  coachWords: false,       // the same instructions as sentences too
  coachAfter: true,        // feedback after the shot
  voice: false,            // speak live instructions
  guides: true,            // composition lines on the viewfinder
  autoTold: false,         // Auto was explained once
  level: true,             // horizon line for views and buildings
  timer: 0,                // 0, 3 or 10 seconds
  mirrorSelfie: true,
  exportFormat: 'jpeg',
};
let cache;
/** For one day Auto was on by default and got saved as if it were a choice. Switch it off once; after that the person's own choice counts. */
export const upgrade = ({ autoIsDefault, ...saved }) => saved.autoByChoice ? saved : { ...saved, auto: false, autoByChoice: true };
export function settings() {
  if (!cache) { try { cache = { ...DEFAULTS, ...upgrade(JSON.parse(localStorage.getItem(KEY) || '{}')) }; } catch { cache = { ...DEFAULTS }; } }
  return cache;
}
export function setSetting(key, value) {
  cache = { ...settings(), [key]: value };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode: keep in memory */ }
  window.dispatchEvent(new CustomEvent('settings', { detail: { key, value } }));
}
export function resetSettings() { cache = upgrade({ ...DEFAULTS }); try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
