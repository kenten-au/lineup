// Tilt and shake from the phone's motion sensors.
import { tiltFrom } from './coach.js';
const D = typeof DeviceOrientationEvent === 'undefined' ? null : DeviceOrientationEvent;
export const motionNeedsTap = () => typeof D?.requestPermission === 'function';
let granted = false;
/** Call from a tap. iPhone asks the person once. */
export async function askMotion() {
  if (!D) return false; if (!motionNeedsTap() || granted) return true;
  try { granted = await D.requestPermission() === 'granted'; } catch { granted = false; }
  return granted;
}
const angle = () => screen.orientation?.angle ?? ((window.orientation || 0) + 360) % 360;
export function watchMotion(isSelfie, onTilt) {
  let tilt = null, shake = null, last = null;
  const on = e => {
    if (e.beta === null || e.gamma === null) return;
    const now = performance.now(); tilt = tiltFrom(e.beta, e.gamma, angle(), isSelfie());
    if (last && now > last.t) { const v = Math.hypot(tilt.pitch - last.pitch, tilt.flat ? tilt.flatX - last.flatX : tilt.roll - last.roll) / Math.max(.008, (now - last.t) / 1000); shake = (shake ?? v) * .9 + Math.min(v, 90) * .1; }
    last = { ...tilt, t: now }; onTilt(tilt);
  };
  addEventListener('deviceorientation', on);
  return { get tilt() { return last && performance.now() - last.t < 1500 ? tilt : null; }, get shake() { return shake; }, get working() { return !!last; }, stop() { removeEventListener('deviceorientation', on); } };
}
