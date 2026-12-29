// Small things the library and the photo page both need.
import { toast, plural, confirmSheet } from '../ui.js';
import { asFile } from '../images.js';
import { current, deletePhoto, putPhoto, isQuotaError } from '../store.js';

/** Only on this device inside Lineup: a camera photo, or a crop made here, that was never saved out. Imports are on the phone already. */
export const needsSaving = p => !p.savedAt && (p.source === 'camera' || !!p.edited?.recipe);
const two = n => String(n).padStart(2, '0');
export function fileFor(p, n = 0) {
  const d = new Date(p.createdAt);
  return asFile(current(p).blob, `lineup-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}${n ? '-' + n : ''}`);
}
const bytes = p => p.blob.size + p.thumb.size + (p.edited ? p.edited.blob.size + p.edited.thumb.size : 0);
const copy = async b => new Blob([await b.arrayBuffer()], { type: b.type });
/** Delete with undo. Safari drops the stored file as soon as its record goes, so undo needs its own copy in memory. */
export async function deleteWithUndo(photos, onUndo) {
  const total = photos.reduce((s, p) => s + bytes(p), 0);
  let kept = null;
  if (total > 150e6) {
    if (!await confirmSheet({ title: `Delete ${plural(photos.length, 'photo')}?`, body: 'This is too much to undo, so it can\'t be reversed. Photos already saved to your phone stay there.', yes: 'Delete', danger: true })) return false;
  } else {
    kept = [];
    for (const p of photos) kept.push({ ...p, blob: await copy(p.blob), thumb: await copy(p.thumb), edited: p.edited ? { ...p.edited, blob: await copy(p.edited.blob), thumb: await copy(p.edited.thumb) } : null });
  }
  for (const p of photos) await deletePhoto(p.id);
  const msg = photos.length === 1 ? 'Photo deleted' : `${photos.length} photos deleted`;
  toast(msg, kept ? { action: 'Undo', onAction: async () => { try { for (const p of kept) await putPhoto(p); onUndo?.(); } catch (e) { toast(explain(e)); } } } : {});
  return true;
}
export const explain = e => isQuotaError(e) ? 'This device is out of space for Lineup. Save some photos to your phone, then delete them here.' : e?.message || 'Something went wrong. Try again.';

/** True for HEIC and HEIF files, by their first bytes, since the name and type are often missing. */
export async function isHeic(file) {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '')) return true;
  try { const s = String.fromCharCode(...new Uint8Array(await file.slice(4, 12).arrayBuffer())); return /^ftyp(hei|hev|mif1|msf1)/.test(s); } catch { return false; }
}
export async function openError(file, e) {
  if (isQuotaError(e)) return explain(e);
  if (await isHeic(file)) return 'This browser can\'t open HEIC photos. Import it in Lineup on your iPhone, or save it as a JPEG first (on a Mac: open it in Preview, then File, Export).';
  if (/^video\//.test(file.type)) return 'This is a video. Lineup works with photos.';
  return 'This file could not be opened as a photo. Save it as a JPEG and try again.';
}
