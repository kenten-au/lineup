// On-device library. Originals are stored byte for byte and never re-encoded.
import { thumbAndSize } from './images.js';
import { takenDate } from './photos/exif.js';
const NAME = 'lineup', VERSION = 1;
let dbp;
function open() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const p = r.result.createObjectStore('photos', { keyPath: 'id' }); p.createIndex('createdAt', 'createdAt');
      const d = r.result.createObjectStore('drafts', { keyPath: 'id' }); d.createIndex('updatedAt', 'updatedAt');
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; r.result.onclose = () => { dbp = null; }; res(r.result); };
    r.onerror = () => { dbp = null; rej(r.error); };
    r.onblocked = () => { dbp = null; rej(new Error('Lineup is open in another tab. Close it and try again.')); };
  });
}
/** fn(store, done) makes requests in one transaction. Resolves to the last request returned, or to what fn passes to done(). */
async function tx(store, mode, fn, again = true) {
  const db = await open(); let t;
  // iPhone drops the connection when the app sleeps for a while. Open it again once.
  try { t = db.transaction(store, mode); } catch (e) { if (!again) throw e; dbp = null; return tx(store, mode, fn, false); }
  return new Promise((res, rej) => {
    let out, rq;
    const fail = () => rej(t.error || rq?.error || new Error('This browser could not store the photo'));
    t.oncomplete = () => res(out); t.onerror = fail; t.onabort = fail;
    rq = fn(t.objectStore(store), v => { out = v; }, e => { rej(e); t.abort(); }); if (rq) rq.onsuccess = () => { out = rq.result; };
  });
}
// Safari's private browsing can refuse to store Blobs. Raw bytes always work, so fall back to those.
const isPacked = v => v && v.__bytes instanceof ArrayBuffer;
const pack = async v => v instanceof Blob ? { __bytes: await v.arrayBuffer(), type: v.type } : v;
const unpack = v => isPacked(v) ? new Blob([v.__bytes], { type: v.type }) : v;
const EACH = ['blob', 'thumb', 'source'];
const revive = r => {
  if (!r) return r;
  const edited = r.edited ? { ...r.edited } : null; if (edited) for (const k of EACH) if (edited[k]) edited[k] = unpack(edited[k]);
  return { ...r, blob: unpack(r.blob), thumb: unpack(r.thumb), edited };
};
async function packAll(rec) {
  const out = { ...rec }; for (const k of ['blob', 'thumb']) if (out[k]) out[k] = await pack(out[k]);
  if (out.edited) { out.edited = { ...out.edited }; for (const k of EACH) if (out.edited[k]) out.edited[k] = await pack(out.edited[k]); }
  return out;
}
let bytesOnly = false;
async function store(rec, write) {
  if (!bytesOnly) {
    try { return await write(rec); }
    catch (e) { if (isQuotaError(e)) throw e; console.warn('Storing photos as raw bytes instead', e); }
  }
  const out = await write(await packAll(rec)); bytesOnly = true; return out;
}
const writePhoto = rec => store(rec, r => tx('photos', 'readwrite', s => s.put(r)));
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const changed = () => window.dispatchEvent(new CustomEvent('library'));
export const isQuotaError = e => e?.name === 'QuotaExceededError' || /quota/i.test(e?.message || '');

/**
 * Photo record: { id, blob, thumb, w, h, takenAt, createdAt, source:'camera'|'import', styleId, favorite, savedAt, edited, critique|null }
 *   takenAt   ms, when the photo was taken: now for the camera, else the EXIF date, else the file's own date.
 *             Sort and group by it through takenTime(p), because records from older versions don't have it.
 *   createdAt ms, when it was added to Lineup.
 *   savedAt   ms, when the person saved or shared it out of Lineup, else null.
 *   edited    null or { blob, thumb, w, h, recipe?, light?, source?, wasSaved? }. recipe is a crop made here, light is light and color (looks.js). source is the imported
 *             edited version that the recipe was applied to, when it wasn't the original.
 */
export async function addPhoto(blob, meta = {}) {
  const { thumb, w, h } = await thumbAndSize(blob), now = Date.now();
  const takenAt = meta.takenAt || (meta.source === 'camera' ? now : await takenDate(blob)) || meta.createdAt || now;
  const rec = { id: uid(), blob, thumb, w, h, createdAt: now, source: 'import', styleId: null, favorite: false, savedAt: null, edited: null, critique: null, ...meta, takenAt };
  await writePhoto(rec);
  askToPersist(); changed();
  return rec;
}
/** When the photo was taken. Older records have no takenAt. Use this for anything about time or order. */
export const takenTime = p => p.takenAt || p.createdAt || 0;
export const getPhoto = async id => revive(await tx('photos', 'readonly', s => s.get(id)));
export const listPhotos = async () => (await tx('photos', 'readonly', s => s.getAll())).map(revive).sort((a, b) => takenTime(b) - takenTime(a) || b.createdAt - a.createdAt);
/** Read and write happen in one step, so two changes at once can't undo each other or bring back a deleted photo. */
export async function updatePhoto(id, patch) {
  const next = await store(patch, part => tx('photos', 'readwrite', (s, done, fail) => {
    const rq = s.get(id);
    rq.onsuccess = () => { if (!rq.result) return done(null); const rec = { ...rq.result, ...part, id }; try { s.put(rec); done(rec); } catch (e) { fail(e); } };
  }));
  if (!next) return null;
  changed(); return revive(next);
}
/** Keep the original and add an edited version that every view then prefers. more: extra fields for `edited`, patch: for the photo itself. */
export async function setEdited(id, blob, more = {}, patch = {}) {
  const { thumb, w, h } = await thumbAndSize(blob);
  return updatePhoto(id, { ...patch, edited: { ...more, blob, thumb, w, h } });
}
export async function putPhoto(rec) { await writePhoto(rec); changed(); }
export async function deletePhoto(id) { await tx('photos', 'readwrite', s => s.delete(id)); changed(); }
/** The version to show and export: the edit when there is one, else the original. */
export const current = p => p.edited ? { ...p, blob: p.edited.blob, thumb: p.edited.thumb, w: p.edited.w, h: p.edited.h } : p;

/** Draft record: { id, name, createdAt, updatedAt, ...anything the studio needs (photo ids, never blobs) } */
export async function saveDraft(d) { const rec = { name: 'Untitled post', createdAt: Date.now(), ...d, id: d.id || uid(), updatedAt: Date.now() }; await tx('drafts', 'readwrite', s => s.put(rec)); return rec; }
export const getDraft = id => tx('drafts', 'readonly', s => s.get(id));
export const listDrafts = async () => (await tx('drafts', 'readonly', s => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);
export const deleteDraft = id => tx('drafts', 'readwrite', s => s.delete(id));

let asked = false;
export async function askToPersist() { if (asked) return; asked = true; try { await navigator.storage?.persist?.(); } catch { /* optional */ } }
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0, persisted: await navigator.storage.persisted?.() || false }; } catch { return { used: 0, quota: 0, persisted: false }; }
}
export async function wipeAll() { await tx('photos', 'readwrite', s => s.clear()); await tx('drafts', 'readwrite', s => s.clear()); changed(); }
