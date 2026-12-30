// Preferences live in localStorage. Photos live in IndexedDB (store.js).
const KEY = 'lineup.settings';
export const DEFAULTS = {
  welcomed: false,
  goal: 'mine',            // 'mine' = photos I take, 'ofme' = photos of me, 'posts' = Instagram posts
  coachBefore: true,       // short briefing before the camera opens
  coachLive: true,         // arrows and signs on the picture while framing
  coachWords: false,       // the same instructions as sentences too
  coachAfter: true,        // feedback after the shot
  voice: false,            // speak live instructions
  guides: true,            // composition lines on the viewfinder
  level: true,             // horizon level
  timer: 0,                // 0, 3 or 10 seconds
  mirrorSelfie: true,
  exportFormat: 'jpeg',
};
let cache;
export function settings() {
  if (!cache) { try { cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { cache = { ...DEFAULTS }; } }
  return cache;
}
export function setSetting(key, value) {
  cache = { ...settings(), [key]: value };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode: keep in memory */ }
  window.dispatchEvent(new CustomEvent('settings', { detail: { key, value } }));
}
export function resetSettings() { cache = { ...DEFAULTS }; try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
