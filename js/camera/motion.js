// Tilt and shake from the phone's motion sensors.
import { tiltFrom, quarterOf } from './coach.js';
const D = typeof DeviceOrientationEvent === 'undefined' ? null : DeviceOrientationEvent;
let granted = false;
export const motionNeedsTap = () => !granted && typeof D?.requestPermission === 'function';
/** Call from a tap. iPhone asks the person once. */
export async function askMotion() {
  if (!D) return false; if (!motionNeedsTap()) return true;
  try { granted = await D.requestPermission() === 'granted'; } catch { granted = false; }
  return granted;
}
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
