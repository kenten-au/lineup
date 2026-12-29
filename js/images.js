// Decode, resize and hand images back to the phone.
export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('This picture could not be opened')); i.src = src; });
}
/** Runs fn with an <img> for the blob, then frees the URL. The browser applies EXIF rotation. */
export async function withImage(blob, fn) {
  const url = URL.createObjectURL(blob);
  try { const img = await loadImage(url); return await fn(img); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
export const imageSize = blob => withImage(blob, i => ({ w: i.naturalWidth, h: i.naturalHeight }));
export function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }
/** 2d context in Display P3 where the screen and browser support it, so iPhone colours survive export. */
export function context(canvas, opts = {}) {
  const p3 = matchMedia('(color-gamut: p3)').matches;
  try { return canvas.getContext('2d', p3 ? { colorSpace: 'display-p3', ...opts } : opts) || canvas.getContext('2d'); } catch { return canvas.getContext('2d'); }
}
export const scaled = async (blob, maxSide) => (await scaledWithSize(blob, maxSide)).canvas;
/** One decode for both the small copy and the full size: a 48 megapixel photo takes about 190 MB each time it is opened. */
export async function scaledWithSize(blob, maxSide) {
  return withImage(blob, img => {
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = makeCanvas(Math.max(1, img.naturalWidth * k), Math.max(1, img.naturalHeight * k));
    const g = context(c); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return { canvas: c, w: img.naturalWidth, h: img.naturalHeight };
  });
}
export const toBlob = (canvas, type = 'image/jpeg', q = 0.95) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Not enough memory to make this picture')), type, q));
/** { thumb, w, h } from a single decode. */
export async function thumbAndSize(blob) {
  const { canvas, w, h } = await scaledWithSize(blob, 640);
  try { return { thumb: await toBlob(canvas, 'image/jpeg', 0.82), w, h }; } finally { canvas.width = canvas.height = 0; }
}
export const makeThumb = async blob => (await thumbAndSize(blob)).thumb;
export const extension = blob => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' })[blob.type] || 'jpg';
export const asFile = (blob, name) => new File([blob], `${name}.${extension(blob)}`, { type: blob.type || 'image/jpeg' });

/**
 * Hand finished files to the phone. Call directly from a tap with files that are ALREADY prepared:
 * iPhone only opens the share sheet right after a tap. Returns 'shared' | 'downloaded' | 'cancelled'.
 * On iPhone the share sheet's "Save Image" puts the full-size file in Photos.
 */
export async function saveFiles(files) {
  const touch = matchMedia('(pointer:coarse)').matches;
  if (touch && navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; if (e.name === 'NotAllowedError') throw new Error('Tap save once more to open the share menu'); if (e.name === 'InvalidStateError') return 'cancelled'; /* a share menu is already open */ }
  }
  for (const f of files) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000); if (files.length > 1) await new Promise(r => setTimeout(r, 250));
  }
  return 'downloaded';
}
