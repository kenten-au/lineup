// Follows a tapped spot from frame to frame by matching a small patch, so coaching stays on the thing the person chose.
const W = 120, R = 7, REACH = 14;
export function createTracker() {
  let canvas, patch = null, px = 0, py = 0, lost = 0;
  function grab(source, sw, sh) {
    const h = Math.round(W * sh / sw); canvas ||= document.createElement('canvas');
    if (canvas.width !== W || canvas.height !== h) { canvas.width = W; canvas.height = h; }
    const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, W, h);
    const d = g.getImageData(0, 0, W, h).data, l = new Uint8Array(W * h);
    for (let i = 0; i < l.length; i++) l[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) >> 2;
    return { l, h };
  }
  const cut = (f, cx, cy) => { const p = new Uint8Array((2 * R + 1) ** 2); let i = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) p[i++] = f.l[(cy + y) * W + cx + x]; return p; };
  return {
    start(video, x, y) { const f = grab(video, video.videoWidth, video.videoHeight); px = Math.round(Math.min(W - R - 1, Math.max(R, x * W))); py = Math.round(Math.min(f.h - R - 1, Math.max(R, y * f.h))); patch = cut(f, px, py); lost = 0; },
    stop() { patch = null; },
    /** → {x,y} fractions, or null once the spot has left the picture. */
    step(video) {
      if (!patch || !video.videoWidth) return null;
      const f = grab(video, video.videoWidth, video.videoHeight); let best = Infinity, bx = px, by = py;
      for (let y = Math.max(R, py - REACH); y <= Math.min(f.h - R - 1, py + REACH); y++) for (let x = Math.max(R, px - REACH); x <= Math.min(W - R - 1, px + REACH); x++) {
        let s = (Math.abs(x - px) + Math.abs(y - py)) * 12, i = 0;
        for (let v = -R; v <= R && s < best; v++) for (let u = -R; u <= R; u++) s += Math.abs(f.l[(y + v) * W + x + u] - patch[i++]);
        if (s < best) { best = s; bx = x; by = y; }
      }
      if (best / patch.length > 34) { if (++lost > 6) patch = null; } else { lost = 0; px = bx; py = by; patch = cut(f, px, py); }
      return patch && { x: px / W, y: py / f.h };
    },
  };
}
