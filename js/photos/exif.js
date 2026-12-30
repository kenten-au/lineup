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

const TURNS = [1, 6, 3, 8];   // EXIF orientation for 0, 90, 180 and 270 degrees clockwise
/** JPEG bytes that show turned clockwise by `quarters`. Only the orientation note changes, so the picture itself keeps every bit. null: can't be done. */
export function turnJpeg(bytes, quarters) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (bytes.length < 4 || v.getUint16(0) !== 0xffd8) return null;
  const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
  const wrap = tiff => { const head = Uint8Array.from([0xff, 0xe1, 0, 0, 69, 120, 105, 102, 0, 0]), n = tiff.length + 8; if (n > 65535) return null; head[2] = n >> 8; head[3] = n & 255; return join(head, tiff); };
  for (let p = 2; p + 4 < bytes.length && bytes[p] === 0xff && bytes[p + 1] !== 0xda;) {
    const size = v.getUint16(p + 2);
    if (bytes[p + 1] !== 0xe1 || v.getUint32(p + 4) !== 0x45786966) { p += 2 + size; continue; }
    const tiff = bytes.slice(p + 10, p + 2 + size), t = new DataView(tiff.buffer), le = t.getUint16(0) === 0x4949, ifd = t.getUint32(4, le), n = t.getUint16(ifd, le), rows = [];
    for (let i = 0; i < n; i++) {
      const at = ifd + 2 + i * 12; rows.push(tiff.slice(at, at + 12)); if (t.getUint16(at, le) !== 0x112) continue;
      const was = TURNS.indexOf(t.getUint16(at + 8, le)); if (was < 0) return null;
      const out = bytes.slice(); new DataView(out.buffer).setUint16(p + 10 + at + 8, TURNS[(was + quarters) % 4], le); return out;
    }
    // No orientation yet: write the list again at the end with one more line. Everything it points to stays where it is.
    const row = new Uint8Array(12), r = new DataView(row.buffer); r.setUint16(0, 0x112, le); r.setUint16(2, 3, le); r.setUint32(4, 1, le); r.setUint16(8, TURNS[quarters % 4], le); rows.push(row);
    const tag = x => new DataView(x.buffer).getUint16(0, le); rows.sort((a, b) => tag(a) - tag(b));
    const count = new Uint8Array(2); new DataView(count.buffer).setUint16(0, n + 1, le); const even = new Uint8Array(tiff.length % 2);
    t.setUint32(4, tiff.length + even.length, le); const seg = wrap(join(tiff, even, count, ...rows, tiff.slice(ifd + 2 + n * 12, ifd + 6 + n * 12)));
    return seg && join(bytes.slice(0, p), seg, bytes.slice(p + 2 + size));
  }
  return join(bytes.slice(0, 2), wrap(Uint8Array.from([77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, TURNS[quarters % 4], 0, 0, 0, 0, 0, 0])), bytes.slice(2));
}
/** How far clockwise a picture has to turn when the phone was held `quarter` turns away from its screen. The front camera looks the other way. */
export const quartersToTurn = (quarter, front) => (front ? quarter : 4 - quarter) % 4;
/** A photo taken sideways with rotation lock on, the right way up. If the camera has already turned it, or it isn't a JPEG, it comes back untouched. */
export async function turnedUpright(blob, quarter, front, screenIsWide) {
  try {
    const { w, h } = await (await import('../images.js')).imageSize(blob); if (w === h || (w > h) !== screenIsWide) return blob;
    const out = turnJpeg(new Uint8Array(await blob.arrayBuffer()), quartersToTurn(quarter, front)); return out ? new Blob([out], { type: blob.type }) : blob;
  } catch (e) { console.warn('Saved as it was taken', e); return blob; }
}
