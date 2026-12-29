// When a photo was taken. Reads only the date from a JPEG's EXIF block, never the location.
/** Milliseconds from EXIF DateTimeOriginal, or null. Takes the first bytes of the file as an ArrayBuffer. */
export function exifDate(buffer) {
  try {
    const v = new DataView(buffer); if (v.getUint16(0) !== 0xFFD8) return null;
    for (let at = 2; at + 4 < v.byteLength;) {
      if (v.getUint8(at) !== 0xFF) return null;
      const mark = v.getUint8(at + 1);
      if (mark === 0xFF) { at++; continue; } // padding
      if (mark === 0xDA || mark === 0xD9) return null; // the picture itself starts here
      const size = v.getUint16(at + 2);
      if (mark === 0xE1 && v.getUint32(at + 4) === 0x45786966) { const d = tiff(v, at + 10); if (d) return d; }
      at += 2 + size;
    }
  } catch { /* cut short or damaged: no date */ }
  return null;
}
function tiff(v, base) {
  const le = String.fromCharCode(v.getUint8(base), v.getUint8(base + 1)) === 'II', u16 = o => v.getUint16(base + o, le), u32 = o => v.getUint32(base + o, le);
  if (u16(2) !== 42) return null;
  const find = (dir, tag) => { for (let i = 0, n = u16(dir); i < n; i++) { const e = dir + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
  const link = find(u32(4), 0x8769); if (!link) return null;
  const dir = u32(link + 8), e = find(dir, 0x9003); if (!e) return null;
  const from = u32(e + 8); let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(base + from + i));
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s); if (!m) return null;
  // Read as the clock on the wall where it was taken, which is how people remember it.
  const [y, mo, d, hh, mi, ss] = m.slice(1).map(Number), t = new Date(y, mo - 1, d, hh, mi, ss);
  return y >= 1900 && t.getMonth() === mo - 1 && t.getDate() === d && t <= Date.now() + 864e5 ? t.getTime() : null;
}
/** EXIF date for a JPEG, else the file's own date, else null. */
export async function takenDate(file) {
  let t = null;
  try { t = exifDate(await file.slice(0, 262144).arrayBuffer()); } catch { /* unreadable: the import itself will say so */ }
  return t ?? (file.lastModified || null);
}
