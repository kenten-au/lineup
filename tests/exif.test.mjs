import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { turnJpeg, quartersToTurn } from '../js/photos/exif.js';
const plain = new Uint8Array(fs.readFileSync(new URL('../assets/ref/portrait.jpg', import.meta.url)));
const picture = b => { for (let p = 2; ;) { if (b[p + 1] === 0xda) return Buffer.from(b.slice(p)); p += 2 + b[p + 2] * 256 + b[p + 3]; } };
/** The orientation a reader finds: first Exif block, first list. */
function orientation(b) {
  for (let p = 2; b[p + 1] !== 0xda; p += 2 + b[p + 2] * 256 + b[p + 3]) if (b[p + 1] === 0xe1 && String.fromCharCode(...b.slice(p + 4, p + 8)) === 'Exif') {
    const t = new DataView(b.buffer, b.byteOffset + p + 10), le = t.getUint16(0) === 0x4949, i0 = t.getUint32(4, le); for (let i = 0; i < t.getUint16(i0, le); i++) if (t.getUint16(i0 + 2 + i * 12, le) === 0x112) return t.getUint16(i0 + 10 + i * 12, le);
  }
  return null;
}
/** A camera's own note, little-endian: its maker, and optionally which way up. */
function withNote(o) {
  const rows = [[0x10f, 2, 6, 100], ...(o ? [[0x112, 3, 1, o]] : [])], t = new Uint8Array(106), v = new DataView(t.buffer); v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, rows.length, true);
  rows.forEach(([a, b, c, d], i) => { v.setUint16(10 + i * 12, a, true); v.setUint16(12 + i * 12, b, true); v.setUint32(14 + i * 12, c, true); v.setUint32(18 + i * 12, d, true); }); t.set(Buffer.from('Apple\0'), 100);
  return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 114]), Buffer.from('Exif\0\0'), t, plain.slice(2)]));
}
test('turning a photo changes its note, never its picture', () => {
  for (const src of [plain, withNote(0), withNote(1)]) for (const [q, o] of [[1, 6], [2, 3], [3, 8]]) { const out = turnJpeg(src, q); assert.equal(orientation(out), o); assert.ok(picture(out).equals(picture(src))); }
  assert.equal(orientation(turnJpeg(withNote(6), 3)), 1, 'turns add up'); assert.ok(Buffer.from(turnJpeg(withNote(0), 1)).includes('Apple'), 'the camera\'s own notes stay');
  assert.equal(turnJpeg(withNote(2), 1), null, 'mirrored: leave it alone'); assert.equal(turnJpeg(new Uint8Array(20), 1), null);
});
test('which way it turns', () => { assert.equal(quartersToTurn(1, false), 3); assert.equal(quartersToTurn(3, false), 1); assert.equal(quartersToTurn(1, true), 1); assert.equal(quartersToTurn(0, false), 0); });
