// Small things the library and the photo page both need.
import { h, icon, sheet, toast, plural, confirmSheet } from '../ui.js';
import { asFile, saveFiles } from '../images.js';
import { current, deletePhoto, putPhoto, updatePhoto, takenTime, isQuotaError } from '../store.js';

/** Only on this device inside Lineup: a camera photo, or an edit made here, that was never saved out. Imports are on the phone already. */
export const needsSaving = p => !p.savedAt && (p.source === 'camera' || !!p.edited?.recipe || !!p.edited?.light);
const two = n => String(n).padStart(2, '0');
const fileName = (p, n) => {
  const d = new Date(takenTime(p));
  return `lineup-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}${n ? '-' + n : ''}`;
};
export const fileFor = (p, n = 0) => asFile(current(p).blob, fileName(p, n));
const blobs = p => [p.blob, p.thumb, p.edited?.blob, p.edited?.thumb, p.edited?.source].filter(Boolean);
const bytes = p => blobs(p).reduce((n, b) => n + b.size, 0);
const copy = async b => new Blob([await b.arrayBuffer()], { type: b.type });
async function copyAll(p) {
  const out = { ...p, blob: await copy(p.blob), thumb: await copy(p.thumb) };
  if (p.edited) { out.edited = { ...p.edited, blob: await copy(p.edited.blob), thumb: await copy(p.edited.thumb) }; if (p.edited.source) out.edited.source = await copy(p.edited.source); }
  return out;
}
/** Delete with undo. Safari drops the stored file as soon as its record goes, so undo needs its own copy in memory. */
export async function deleteWithUndo(photos, onUndo) {
  let kept = null;
  if (photos.reduce((n, p) => n + bytes(p), 0) <= 150e6) try { kept = []; for (const p of photos) kept.push(await copyAll(p)); } catch (e) { console.warn('No copy for undo', e); kept = null; }
  if (!kept && !await confirmSheet({ title: `Delete ${plural(photos.length, 'photo')}?`, body: 'There isn\'t enough room to keep a copy for undo, so this can\'t be reversed. Photos already saved to your phone stay there.', yes: 'Delete', danger: true })) return false;
  for (const p of photos) await deletePhoto(p.id);
  const msg = photos.length === 1 ? 'Photo deleted' : `${photos.length} photos deleted`;
  toast(msg, kept ? { action: 'Undo', onAction: async () => { try { for (const p of kept) await putPhoto(p); onUndo?.(); } catch (e) { toast(explain(e)); } } } : {});
  return true;
}
/** Note that photos left Lineup. The files are already out, so a full disk here must not look like a failed save. */
export async function markSaved(ids) {
  const savedAt = Date.now();
  for (const id of ids) try { await updatePhoto(id, { savedAt }); } catch (e) { console.warn('Could not note the save', e); }
}

/** Files to back up for one photo: the version on show, plus the untouched original when that is only in Lineup too. */
const backupFiles = (p, n) => [fileFor(p, n), ...(p.edited && p.source === 'camera' ? [asFile(p.blob, fileName(p, n) + '-original')] : [])];
/** Small groups, so the share menu opens quickly and the phone doesn't run out of memory. */
export function batches(photos, most = 10, room = 80e6) {
  const out = []; let files = 0, size = 0;
  photos.forEach((p, i) => {
    const list = backupFiles(p, i + 1), s = list.reduce((n, f) => n + f.size, 0);
    if (!out.length || files + list.length > most || size + s > room) { out.push({ ids: [], files: [] }); files = size = 0; }
    const b = out[out.length - 1]; b.ids.push(p.id); b.files.push(...list); files += list.length; size += s;
  });
  return out;
}
/** Walks through saving every photo that is only in Lineup, one tap for each group. */
export function backupSheet(photos) {
  const list = photos.filter(needsSaving); if (!list.length) return toast('Everything you took is already saved');
  const groups = batches(list), touch = matchMedia('(pointer:coarse)').matches; let at = 0, saved = 0, busy = false;
  const text = h('p', { 'aria-live': 'polite' }), bar = h('progress', { max: list.length, value: 0, 'aria-label': 'Photos saved' }), label = h('span', {}), btn = h('button', { type: 'button', class: 'btn primary', onclick: next }, icon('download'), label);
  const s = sheet('Save all photos to this device', h('div', { class: 'ph-backup' }, text, bar, btn));
  function draw() {
    const g = groups[at]; bar.value = saved;
    text.textContent = saved ? `${saved} of ${list.length} done. Keep going until the last group.` : `${plural(list.length, 'photo')} ${list.length === 1 ? 'is' : 'are'} only in Lineup.${groups.length > 1 ? ` They are saved in ${groups.length} groups, one tap each.` : ''}${touch ? ' In the menu that opens, choose Save Image or Save Images.' : ''}`;
    label.textContent = groups.length === 1 ? `Save ${plural(g.ids.length, 'photo')}` : saved ? `Save the next ${g.ids.length}` : `Save the first ${g.ids.length}`;
  }
  async function next() {
    if (busy) return; busy = true;
    try {
      const g = groups[at], r = await saveFiles(g.files); if (r === 'cancelled') return;
      await markSaved(g.ids); saved += g.ids.length; at++;
      if (at < groups.length) return draw();
      s.close(); toast(r === 'shared' ? 'All done. Check Photos to see that they arrived.' : `${plural(saved, 'photo')} downloaded`);
    } catch (e) { toast(explain(e)); } finally { busy = false; }
  }
  draw(); return s;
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
