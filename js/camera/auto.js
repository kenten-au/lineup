// Takes the photo by itself: lined up, held still and sharp for a moment. Pure rules, so tests/auto.test.mjs can check them.
// Google's Photobooth works the same way: it waits for a steady camera, throws out blurred frames and shows what it is waiting for.
export function createAuto({ hold = 900, rest = 1500 } = {}) {
  let since = null, last = -Infinity, armed = true, steady = false, shaky = null, off = null, sharps = [];
  const clear = () => { since = null; shaky = null; };
  return {
    /** False right after a photo, until there is something new to take. */
    get armed() { return armed; },
    reset() { clear(); armed = true; last = -Infinity; steady = false; sharps = []; },
    /** One photo per picture: the next one needs a new view, a new pose or a new start. */
    taken(now) { clear(); armed = false; last = now; sharps = []; },
    /**
     * look: { ok: the coach is happy, busy: a menu is open, shake: degrees per second or null without a sensor,
     *         moved: how far the picture shifted since the last look, in 1/32 of its width, changed: from the last photo, sharp: 0-1, slow: nothing to recognise, so wait longer }
     * → { p: 0-1 how far along, fire, why: 'still' when only the shaking is in the way }
     */
    update(look, now) {
      const { ok, busy = false, shake = null, moved = 0, changed = 1, sharp = 1, slow = false } = look;
      // A little easier to stay steady than to become it, so a small wobble doesn't start the wait again.
      const s = steady ? 6 : 4, m = (shake === null ? .2 : .28) * (steady ? 1.3 : 1); steady = (shake === null || shake < s) && moved < m;
      sharps = [...sharps.filter(x => now - x.t < 3000), { t: now, v: sharp }];
      // A plain wall or a dark room never looks crisp. Then "as sharp as it has been" is good enough.
      const focused = sharp >= .12 || (sharps.length >= 5 && sharp >= Math.max(...sharps.map(x => x.v)) * .8);
      if (ok) off = null; else off ??= now;   // one look that wavers is not a new picture
      if (!armed && now - last > rest && (changed > .035 || (off !== null && now - off > 800))) armed = true;
      if (busy || !ok || !armed || now - last < rest) { clear(); return { p: 0, fire: false, why: null }; }
      if (!steady || !focused) { since = null; shaky ??= now; return { p: 0, fire: false, why: !steady && now - shaky > 700 ? 'still' : null }; }
      shaky = null; since ??= now; const p = Math.min(1, (now - since) / (slow ? hold * 2.8 : hold));
      return { p, fire: p >= 1, why: null };
    },
  };
}
const W = 32, H = 24;
/** Two tiny grey pictures → how different they are. Overall brightness is taken out, so a lamp or a new exposure isn't movement. */
export function difference(a, b) {
  if (!a || !b) return 1; let ma = 0, mb = 0, d = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma = ma / a.length || 1; mb = mb / b.length || 1;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] / ma - b[i] / mb); return d / a.length * Math.min(.5, (ma + mb) / 2 / 255) ;
}
/** How far the picture moved: the difference, compared with how busy the picture is. A plain sky changes little even when the phone shakes a lot. */
export function shift(a, b) {
  if (!a || !b) return 1; let m = 0, g = 0, d = 0, k = 0, ma = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; m += b[i]; } const f = m ? ma / m : 1;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; g += (Math.abs(b[i + 1] - b[i]) + Math.abs(b[i + W] - b[i])) / 2; d += Math.abs(a[i] / f - b[i]); k++; }
  return d / k / Math.max(1.5, g / k);
}
export function createStillness(makeCanvas) {
  let c = null, last = null, mark = null;
  return {
    look(video) {
      c ||= makeCanvas(W, H); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, now = new Float32Array(W * H); for (let i = 0, j = 0; i < now.length; i++, j += 4) now[i] = d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114;
      const out = { moved: shift(last, now), changed: difference(mark, now) }; last = now; return out;
    },
    mark() { mark = last; }, reset() { last = mark = null; },
  };
}
