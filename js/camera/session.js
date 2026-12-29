// Owns the camera stream: opening, zoom, light and full-quality capture. No page elements except the <video> it is given.
//
// Facts this relies on (WebKit source):
// - takePhoto returns the smallest size unless imageWidth AND imageHeight are both given.
// - after takePhoto fails, the track can stay broken, so the stream is reopened.
// - lens names are translated, so they are never read.
import { makeCanvas, context, toBlob } from '../images.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('The camera took too long')), ms); })]).finally(() => clearTimeout(t)); };
const stopAll = s => s?.getTracks().forEach(t => t.stop());

export function createSession(video, { onChange = () => {}, onEnded = () => {} } = {}) {
  let stream = null, track = null, shooter = null, photoCaps = null, facing = 'environment', zoom = null, token = 0, busy = null, line = Promise.resolve(), wanted = null, viaTorch = false;
  const caps = () => { try { return track?.getCapabilities?.() || {}; } catch { return {}; } };
  const conf = () => { try { return track?.getSettings?.() || {}; } catch { return {}; } };
  /** Constraint changes run strictly one after another. */
  const apply = c => { const t = track, p = line.then(() => { if (t && t === track && t.readyState === 'live') return t.applyConstraints({ advanced: [c] }); }); line = p.catch(() => {}); return p; };

  async function open(want = facing, startZoom = zoom) {
    const mine = ++token; shut(); facing = want;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('No camera access'), { name: 'NotSupportedError' });
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: want }, width: { ideal: 4032 }, height: { ideal: 3024 } } });
    if (mine !== token) { stopAll(s); return false; }
    stream = s; track = s.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (stream === s) onEnded(); });
    video.srcObject = s;
    try { await video.play(); } catch { /* autoplay attributes cover this */ }
    if (!video.videoWidth) await within(new Promise(r => video.addEventListener('loadedmetadata', r, { once: true })), 8000).catch(() => {});
    if (mine !== token) return false;
    shooter = null; photoCaps = null;
    if ('ImageCapture' in window) {
      try { shooter = new ImageCapture(track); photoCaps = await within(shooter.getPhotoCapabilities(), 3000); } catch { photoCaps = null; }
      if (mine !== token) return false;
    }
    const z = caps().zoom; zoom = z ? conf().zoom ?? 1 : null;
    if (z && startZoom) await setZoom(startZoom).catch(() => {});
    onChange(); return mine === token;
  }
  function shut() { const s = stream; stream = track = shooter = null; video.srcObject = null; stopAll(s); }
  /** Only the newest zoom in a fast pinch is sent. */
  function setZoom(v) {
    const z = caps().zoom; if (!z) return Promise.resolve(null);
    const already = wanted !== null; wanted = Math.min(z.max, Math.max(z.min, v)); zoom = wanted; if (already) return line;
    const t = track, p = line.then(async () => { const next = wanted; wanted = null; if (t !== track || t?.readyState !== 'live') return; await t.applyConstraints({ advanced: [{ zoom: next }] }); });
    line = p.catch(() => { wanted = null; }); return p;
  }
  const torch = on => apply({ torch: on });
  const hasTorch = () => !!caps().torch, modes = () => photoCaps?.fillLightMode || [];

  async function still(flash) {
    const max = k => photoCaps?.[k]?.max || 0, o = {};
    if (max('imageWidth') && max('imageHeight')) { o.imageWidth = max('imageWidth'); o.imageHeight = max('imageHeight'); }
    if (flash === 'lamp') o.fillLightMode = 'flash'; else if (modes().includes('off')) o.fillLightMode = 'off';
    const blob = await within(shooter.takePhoto(o), 5000);
    if (!blob?.size) throw new Error('Empty picture');
    return blob;
  }
  async function frame() {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) throw new Error('The camera isn\'t ready yet');
    const c = makeCanvas(w, h); context(c).drawImage(video, 0, 0, w, h);
    const blob = await toBlob(c, 'image/jpeg', .96); c.width = c.height = 0; return blob;
  }
  async function withTorch(fn) { await torch(true); await wait(300); try { return await fn(); } finally { await torch(false).catch(() => {}); } }

  /** → { blob, method: 'photo' | 'frame', stream: [w, h], flash: bool }. The photo blob is exactly what the camera made. */
  function capture({ flash = false } = {}) {
    if (busy) return busy;
    const run = async () => {
      await line;
      const size = [video.videoWidth, video.videoHeight], light = flash && canFlash(), done = (blob, method, lit) => ({ blob, method, stream: size, flash: !!lit });
      const lamp = light && !viaTorch && (modes().includes('flash') || hasTorch());
      if (shooter && track?.readyState === 'live') {
        try {
          if (light && !lamp) return done(await withTorch(() => still(null)), 'photo', true);
          return done(await still(lamp ? 'lamp' : null), 'photo', lamp);
        } catch (e) {
          console.warn('takePhoto failed', e);
          // Take the live picture now so the moment isn't lost, unless flash was asked for: that needs a second try.
          const spare = light ? null : await frame().catch(() => null);
          if (lamp) viaTorch = true;
          // If the camera won't reopen, keep the spare picture and let the view offer to start again.
          try { await open(facing, zoom); } catch (err) { if (!spare) throw err; onEnded(); return done(spare, 'frame', false); }
          if (light && hasTorch() && shooter) {
            try { return done(await withTorch(() => still(null)), 'photo', true); } catch { await open(facing, zoom).catch(() => {}); }
          }
          if (spare) return done(spare, 'frame', false);
        }
      }
      if (light && hasTorch()) return done(await withTorch(frame), 'frame', true);
      return done(await frame(), 'frame', false);
    };
    return busy = run().finally(() => { busy = null; });
  }
  const canFlash = () => modes().includes('flash') || hasTorch();
  return {
    open, capture, setZoom, canFlash,
    close() { token++; shut(); },
    get live() { return !!track && track.readyState === 'live' && !track.muted; },
    get busy() { return !!busy; },
    get zoom() { return zoom; }, get zoomRange() { const z = caps().zoom; return z && z.max > z.min ? z : null; },
    get facing() { return facing; },
    /** True when the lens faces the person holding the phone (or sitting at the computer). */
    get selfie() { const f = conf().facingMode; return f ? f === 'user' : facing === 'user' || matchMedia('(pointer:fine)').matches; },
    get size() { return [video.videoWidth, video.videoHeight]; },
  };
}
