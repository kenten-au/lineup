// On-device library. Originals are stored byte for byte and never re-encoded.
import { makeThumb, imageSize } from './images.js';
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
    r.onblocked = () => rej(new Error('Lineup is open in another tab. Close it and try again.'));
  });
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); let out;
    const rq = fn(t.objectStore(store)); if (rq) rq.onsuccess = () => { out = rq.result; };
    const fail = () => rej(t.error || rq?.error || new Error('This browser could not store the photo'));
    t.oncomplete = () => res(out); t.onerror = fail; t.onabort = fail;
  });
}
// Safari's private browsing can refuse to store Blobs. Raw bytes always work, so fall back to those.
const isPacked = v => v && v.__bytes instanceof ArrayBuffer;
const pack = async v => v instanceof Blob ? { __bytes: await v.arrayBuffer(), type: v.type } : v;
const unpack = v => isPacked(v) ? new Blob([v.__bytes], { type: v.type }) : v;
const revive = r => r && ({ ...r, blob: unpack(r.blob), thumb: unpack(r.thumb), edited: r.edited ? { ...r.edited, blob: unpack(r.edited.blob), thumb: unpack(r.edited.thumb) } : null });
let bytesOnly = false;
async function writePhoto(rec) {
  if (!bytesOnly) {
    try { return await tx('photos', 'readwrite', s => s.put(rec)); }
    catch (e) { if (isQuotaError(e)) throw e; console.warn('Storing photos as raw bytes instead', e); }
  }
  const raw = { ...rec, blob: await pack(rec.blob), thumb: await pack(rec.thumb), edited: rec.edited ? { ...rec.edited, blob: await pack(rec.edited.blob), thumb: await pack(rec.edited.thumb) } : null };
  await tx('photos', 'readwrite', s => s.put(raw)); bytesOnly = true;
}
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const changed = () => window.dispatchEvent(new CustomEvent('library'));
export const isQuotaError = e => e?.name === 'QuotaExceededError' || /quota/i.test(e?.message || '');

/**
 * Photo record: { id, blob, thumb, w, h, createdAt, source:'camera'|'import', styleId, favorite,
 *   savedAt (ms, when the person exported it to their phone, else null), edited:{blob,thumb,w,h}|null, critique|null }
 */
export async function addPhoto(blob, meta = {}) {
  const { w, h } = await imageSize(blob);
  const rec = { id: uid(), blob, thumb: await makeThumb(blob), w, h, createdAt: Date.now(), source: 'import', styleId: null, favorite: false, savedAt: null, edited: null, critique: null, ...meta };
  await writePhoto(rec);
  askToPersist(); changed();
  return rec;
}
export const getPhoto = async id => revive(await tx('photos', 'readonly', s => s.get(id)));
export const listPhotos = async () => (await tx('photos', 'readonly', s => s.getAll())).map(revive).sort((a, b) => b.createdAt - a.createdAt);
export async function updatePhoto(id, patch) {
  const cur = await getPhoto(id); if (!cur) return null;
  const next = { ...cur, ...patch, id }; await writePhoto(next); changed(); return next;
}
/** Keep the original and add an edited version that every view then prefers. */
export async function setEdited(id, blob) {
  const { w, h } = await imageSize(blob);
  return updatePhoto(id, { edited: { blob, thumb: await makeThumb(blob), w, h } });
}
export async function putPhoto(rec) { await writePhoto(rec); changed(); }
export async function deletePhoto(id) { await tx('photos', 'readwrite', s => s.delete(id)); changed(); }
/** The version to show and export: the edit when there is one, else the original. */
export const current = p => p.edited ? { ...p, ...p.edited } : p;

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
