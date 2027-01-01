// Owns the camera stream: opening, zoom, light and full-quality capture. No page elements except the <video> it is given.
//
// Facts this relies on (WebKit source):
// - takePhoto returns the smallest size unless imageWidth AND imageHeight are both given.
// - after takePhoto fails, the track can stay broken, so the stream is reopened.
// - Safari has no focus or exposure control for web pages (in the source every one is still marked "to add"). Chrome on Android has.
// - lens names are translated, so they are never read.
import { makeCanvas, context, toBlob } from '../images.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('The camera took too long')), ms); })]).finally(() => clearTimeout(t)); };
const stopAll = s => s?.getTracks().forEach(t => t.stop());

let parked = null;
/** The camera the last screen left running, if it is the right one. Otherwise it is switched off. */
function unpark(want) {
  const p = parked; parked = null; if (!p) return null; clearTimeout(p.timer);
  if (p.facing === want && p.stream.getVideoTracks()[0]?.readyState === 'live') return p;
  stopAll(p.stream); return null;
}
export function createSession(video, { onChange = () => {}, onEnded = () => {} } = {}) {
  let stream = null, track = null, shooter = null, photoCaps = null, facing = 'environment', zoom = null, token = 0, busy = null, closing = false, line = Promise.resolve(), wanted = null, viaTorch = false, normal = null;
  const caps = () => { try { return track?.getCapabilities?.() || {}; } catch { return {}; } };
  const conf = () => { try { return track?.getSettings?.() || {}; } catch { return {}; } };
  /** Constraint changes run strictly one after another. */
  const apply = c => { const t = track, p = line.then(() => { if (t && t === track && t.readyState === 'live') return t.applyConstraints({ advanced: [c] }); }); line = p.catch(() => {}); return p; };

  async function open(want = facing, startZoom = zoom) {
    const mine = ++token; shut(); facing = want;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('No camera access'), { name: 'NotSupportedError' });
    const kept = unpark(want), s = kept?.stream || await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: want }, width: { ideal: 4032 }, height: { ideal: 3024 } } });
    if (mine !== token) { stopAll(s); return false; }
    stream = s; track = s.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (stream === s) onEnded(); });
    // A call or another app can pause the picture without closing the page. If it doesn't come back by itself, start again.
    track.addEventListener('mute', () => setTimeout(() => { if (stream === s && s.getVideoTracks()[0].muted) onEnded(); }, 1500));
    video.srcObject = s;
    try { await video.play(); } catch { /* autoplay attributes cover this */ }
    if (!video.videoWidth) await within(new Promise(r => video.addEventListener('loadedmetadata', r, { once: true })), 8000).catch(() => {});
    if (mine !== token) return false;
    shooter = null; photoCaps = null;
    if ('ImageCapture' in window) {
      try { shooter = new ImageCapture(track); photoCaps = await within(shooter.getPhotoCapabilities(), 3000); } catch { photoCaps = null; }
      if (mine === token) await matchShape();
      if (mine !== token) return false;
    }
    const z = caps().zoom; zoom = z ? conf().zoom ?? 1 : null; normal = kept ? kept.normal : zoom;
    if (kept && (caps().focusMode || []).includes('continuous')) apply({ focusMode: 'continuous' }).catch(() => {});   // forget what the last screen focused on
    const to = startZoom || (kept ? normal : null); if (z && to) await setZoom(to).catch(() => {});
    onChange(); return mine === token;
  }
  /** Some phones preview 16:9 but save 4:3. Ask for a preview in the photo's shape, so the edges on screen are the real edges. */
  async function matchShape() {
    const w = photoCaps?.imageWidth?.max, h = photoCaps?.imageHeight?.max, long = (a, b) => Math.max(a, b) / Math.min(a, b);
    if (!w || !h || !video.videoWidth || Math.abs(long(w, h) - long(video.videoWidth, video.videoHeight)) < .04) return;
    const t = track; await within(t.applyConstraints({ width: { ideal: w }, height: { ideal: h }, aspectRatio: { ideal: w / h } }), 2500).catch(() => {});
  }
  function shut() { const s = stream; stream = track = shooter = null; video.srcObject = null; stopAll(s); }
  /** Leaving this screen: the next one can go on with the same camera. That is faster, and some iPhones ask for permission every time it opens. */
  function park() {
    if (busy || document.hidden || track?.readyState !== 'live') return close();
    unpark(null); token++; parked = { stream, facing, normal, timer: setTimeout(unpark, 1200, null) }; stream = track = shooter = null; video.srcObject = null;
  }
  function close() { if (busy) { closing = true; return; } token++; shut(); }
  /** Only the newest zoom in a fast pinch is sent. */
  function setZoom(v) {
    const z = caps().zoom; if (!z) return Promise.resolve(null);
    const already = wanted !== null; wanted = Math.min(z.max, Math.max(z.min, v)); zoom = wanted; if (already) return line;
    const t = track, p = line.then(async () => { const next = wanted; wanted = null; if (t !== track || t?.readyState !== 'live') return; await t.applyConstraints({ advanced: [{ zoom: next }] }); });
    line = p.catch(() => { wanted = null; }); return p;
  }
  /** True when the camera itself can be told to be brighter or darker, or where to focus. */
  const evRange = () => { const r = caps().exposureCompensation; return r && r.max > r.min ? r : null; };
  /** Brightness in stops. Resolves to true when the camera does it, false when the photo has to be changed afterwards. */
  async function setBrightness(ev) {
    const r = evRange(); if (!r) return false;
    try { await apply({ ...((caps().exposureMode || []).includes('continuous') ? { exposureMode: 'continuous' } : {}), exposureCompensation: Math.min(r.max, Math.max(r.min, ev)) }); return true; } catch { return false; }
  }
  /** Asks the camera to focus on a spot. Resolves to false when it can't be told where. */
  async function focusAt(x, y) {
    const c = caps(), mode = (c.focusMode || []).includes('single-shot') ? 'single-shot' : (c.focusMode || []).includes('continuous') ? 'continuous' : null;
    if (!mode || !navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest) return false;
    try { await apply({ pointsOfInterest: [{ x, y }], focusMode: mode }); return true; } catch { return false; }
  }
  const torch = on => apply({ torch: on });
  const hasTorch = () => !!caps().torch, modes = () => photoCaps?.fillLightMode || [];

  async function still(flash) {
    const max = k => photoCaps?.[k]?.max || 0, o = {};
    if (max('imageWidth') && max('imageHeight')) { o.imageWidth = max('imageWidth'); o.imageHeight = max('imageHeight'); }
    if (flash === 'lamp') o.fillLightMode = 'flash'; else if (modes().includes('off')) o.fillLightMode = 'off';
    const blob = await within(shooter.takePhoto(o), 8000);
    if (!blob?.size) throw new Error('Empty picture');
    return blob;
  }
  /** Copies the live picture. The spare is held only until the real photo arrives. */
  function grab() {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h || video.readyState < 2) throw new Error('The camera isn\'t ready yet');
    const c = makeCanvas(w, h); context(c).drawImage(video, 0, 0, w, h); return c;
  }
  const drop = c => { if (c) c.width = c.height = 0; };
  const encode = async c => { try { return await toBlob(c, 'image/jpeg', .96); } finally { drop(c); } };
  const frame = async () => encode(grab());
  async function withTorch(fn) { await torch(true).catch(() => {}); await wait(300); try { return await fn(); } finally { await torch(false).catch(() => {}); } }

  /** → { blob, method: 'photo' | 'frame', stream: [w, h], flash: bool }. The photo blob is exactly what the camera made. */
  function capture({ flash = false } = {}) {
    if (busy) return busy;
    const run = async () => {
      await within(line, 1500).catch(() => {});   // a stuck zoom change must not block the shutter
      const size = [video.videoWidth, video.videoHeight], light = flash && canFlash(), done = (blob, method, lit) => ({ blob, method, stream: size, flash: !!lit });
      const lamp = light && !viaTorch && (modes().includes('flash') || hasTorch());
      if (shooter && track?.readyState === 'live') {
        // Keep the live picture from the moment of the tap, in case the camera fails or the person leaves. Never delays takePhoto.
        const photo = light && !lamp ? withTorch(() => still(null)) : still(lamp ? 'lamp' : null); photo.catch(() => {});
        let kept = null; try { kept = grab(); } catch { /* no picture yet */ }
        try { const blob = await photo; drop(kept); return done(blob, 'photo', light); }
        catch (e) {
          console.warn('takePhoto failed', e);
          const spare = await (kept ? encode(kept) : frame()).catch(() => null);
          if (lamp) viaTorch = true;
          if (closing) { if (spare) return done(spare, 'frame', false); throw e; }   // the person has left: don't switch the camera on again
          // If the camera won't reopen, keep the spare picture and let the view offer to start again.
          try { await open(facing, zoom); } catch (err) { if (!spare) throw err; onEnded(); return done(spare, 'frame', false); }
          if (closing && spare) return done(spare, 'frame', false);
          if (light && hasTorch() && shooter) {
            try { return done(await withTorch(() => still(null)), 'photo', true); } catch { await open(facing, zoom).catch(() => {}); }
          }
          if (spare) return done(spare, 'frame', false);
        }
      }
      if (light && hasTorch()) return done(await withTorch(frame), 'frame', true);
      return done(await frame(), 'frame', false);
    };
    return busy = run().finally(() => { busy = null; if (closing) { closing = false; token++; shut(); } });
  }
  const canFlash = () => modes().includes('flash') || hasTorch();
  return {
    open, capture, setZoom, canFlash, setBrightness, focusAt,
    get ownBrightness() { return !!evRange(); },
    /** While a photo is being taken, the camera stays on until it has arrived. */
    close, park,
    /** The person came back before the photo arrived. */
    keepOpen() { closing = false; },
    get live() { return !!track && track.readyState === 'live' && !track.muted; },
    get busy() { return !!busy; },
    get zoom() { return zoom; }, get zoomRange() { const z = caps().zoom; return z && z.max > z.min ? z : null; },
    get facing() { return facing; },
    /** True when the lens faces the person holding the phone (or sitting at the computer). */
    get selfie() { const f = conf().facingMode; return f ? f === 'user' : facing === 'user' || matchMedia('(pointer:fine)').matches; },
    get size() { return [video.videoWidth, video.videoHeight]; },
  };
}
