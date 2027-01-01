// Tilt and shake from the phone's motion sensors.
import { tiltFrom, quarterOf } from './coach.js'; import { settings, setSetting } from '../settings.js';
const D = typeof DeviceOrientationEvent === 'undefined' ? null : DeviceOrientationEvent;
let granted = false;
export const motionNeedsTap = () => !granted && typeof D?.requestPermission === 'function';
/** Call from a tap. iPhone asks the person once. */
export async function askMotion() {
  if (!D) return false; if (!motionNeedsTap()) return true;
  try { granted = await D.requestPermission() === 'granted'; if (settings().motionNo === granted) setSetting('motionNo', !granted); } catch { granted = false; }   // an error means it wasn't a tap, not a no
  return granted;
}
/** True when the phone still has to ask about motion. Chrome says so. Safari doesn't tell, but readings arrive if it remembers an earlier yes. */
export async function motionOpen() {
  if (!motionNeedsTap()) return false;
  try { const { state } = await navigator.permissions.query({ name: 'gyroscope' }); granted = state === 'granted'; return state === 'prompt'; } catch { /* Safari doesn't know this name */ }
  return !await arriving(250);
}
const arriving = ms => new Promise(done => {
  const end = ok => { clearTimeout(t); removeEventListener('deviceorientation', on); if (ok) granted = true; done(ok); }, on = e => { if (e.beta !== null) end(true); }, t = setTimeout(end, ms, false);
  addEventListener('deviceorientation', on);
});
// window.orientation has meant the same thing on every iPhone (90: top of the phone to the left), so it goes first.
const angle = () => typeof window.orientation === 'number' ? (window.orientation + 360) % 360 : screen.orientation?.angle || 0;
export function watchMotion(isSelfie, onTilt) {
  let tilt = null, shake = null, last = null, quarter = 0;
  const on = e => {
    if (e.beta === null || e.gamma === null) return;
    const now = performance.now(); tilt = tiltFrom(e.beta, e.gamma, angle(), isSelfie()); quarter = quarterOf(tilt, quarter);
    if (last && now > last.t) { const v = Math.hypot(tilt.pitch - last.pitch, tilt.flat ? tilt.flatX - last.flatX : tilt.roll - last.roll) / Math.max(.008, (now - last.t) / 1000); shake = (shake ?? v) * .9 + Math.min(v, 90) * .1; }
    last = { ...tilt, t: now }; onTilt(tilt);
  };
  addEventListener('deviceorientation', on);
  return { get tilt() { return last && performance.now() - last.t < 1500 ? tilt : null; }, get shake() { return shake; },
    /** Quarter turns the phone is held away from what the page shows. Not 0 only while rotation lock is on. */
    get quarter() { return this.tilt ? quarter : 0; }, get working() { return !!last; }, stop() { removeEventListener('deviceorientation', on); } };
}
