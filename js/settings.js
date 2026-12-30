// Preferences live in localStorage. Photos live in IndexedDB (store.js).
const KEY = 'lineup.settings';
export const DEFAULTS = {
  welcomed: false,
  goal: 'mine',            // where Lineup opens on a phone: 'posts' = Create, anything else = the camera
  auto: true,              // take the photo when it is lined up and still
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
/** Settings are saved all together, so an old "off" may never have been a choice. Auto became the default on 30 December 2026: switch it on once. */
export const upgrade = saved => saved.autoIsDefault ? saved : { ...saved, auto: true, autoIsDefault: true };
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
