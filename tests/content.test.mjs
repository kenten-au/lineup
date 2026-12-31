// node --test tests/content.test.mjs        checks the content and the offline file list
// node tests/content.test.mjs --write       refreshes the file list and versions in sw.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), at = p => join(ROOT, p);
const walk = d => !existsSync(at(d)) ? [] : readdirSync(at(d), { withFileTypes: true }).flatMap(f => f.name.startsWith('.') ? [] : f.isDirectory() ? walk(`${d}/${f.name}`) : [`${d}/${f.name}`]);
const only = (d, re) => walk(d).filter(f => re.test(f));
const wanted = () => ['index.html', 'manifest.webmanifest', ...only('css', /\.css$/), ...only('js', /\.m?js$/), ...only('assets/fonts', /\.woff2$/), ...only('assets/icons', /\.(png|svg)$/), ...only('assets/ref', /\.(jpe?g|png|webp|avif|json)$/)].sort();
const hash = files => { const h = createHash('sha256'); for (const f of files) h.update(f).update('\0').update(readFileSync(at(f))); return h.digest('hex').slice(0, 10); };
const vendor = () => walk('vendor').sort();

if (process.argv.includes('--write')) {
  const files = wanted(), sw = readFileSync(at('sw.js'), 'utf8')
    .replace(/const VERSION = '[^']*'/, `const VERSION = '${hash(files)}'`).replace(/const VENDOR = '[^']*'/, `const VENDOR = '${hash(vendor())}'`)
    .replace(/(\/\* files:start \*\/\n)[\s\S]*?(\n\/\* files:end \*\/)/, (_, a, b) => `${a}const FILES = [\n${files.map(f => `  '${f}',`).join('\n')}\n];${b}`);
  writeFileSync(at('sw.js'), sw);
  console.log(`sw.js now lists ${files.length} files`);
} else {
  const { STYLES, GROUPS, photoFor } = await import('../js/data/styles.js');
  const { PRINCIPLES } = await import('../js/data/principles.js');
  const { OVERLAYS, guidesFor, targets, bestFlip } = await import('../js/overlays.js');
  const { ICONS } = await import('../js/icons.js');
  const sw = readFileSync(at('sw.js'), 'utf8');
  const listed = [...sw.match(/files:start \*\/([\s\S]*?)\/\* files:end/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const styleIds = new Set(STYLES.map(s => s.id)), principleIds = new Set(PRINCIPLES.map(p => p.id));
  const FIX = 'Run: node tests/content.test.mjs --write';

  test('offline list matches the files on disk', () => assert.deepEqual([...listed].sort(), wanted(), FIX));
  test('offline version matches the file contents', () => {
    assert.equal(sw.match(/const VERSION = '([^']*)'/)[1], hash(wanted()), FIX);
    assert.equal(sw.match(/const VENDOR = '([^']*)'/)[1], hash(vendor()), FIX);
  });
  test('ids are unique', () => { assert.equal(styleIds.size, STYLES.length); assert.equal(principleIds.size, PRINCIPLES.length); });
  test('styles point at real groups, guides and ideas', () => {
    for (const s of STYLES) {
      assert.ok(GROUPS.some(g => g.id === s.group), `${s.id}: group ${s.group}`);
      assert.ok(s.overlays.length && s.steps.length && s.mistakes.length, `${s.id}: missing content`);
      for (const o of s.overlays) assert.ok(OVERLAYS[o], `${s.id}: guide ${o}`);
      for (const p of s.principles) assert.ok(principleIds.has(p), `${s.id}: idea ${p}`);
    }
  });
  test('ideas point at real guides and styles', () => {
    for (const p of PRINCIPLES) {
      assert.ok(OVERLAYS[p.overlay], `${p.id}: guide ${p.overlay}`);
      for (const s of p.styles) assert.ok(styleIds.has(s), `${p.id}: style ${s}`);
    }
  });
  test('every example photo exists and is described', () => {
    assert.ok(existsSync(at('assets/ref/refs.json')), 'assets/ref/refs.json is missing');
    const refs = JSON.parse(readFileSync(at('assets/ref/refs.json'), 'utf8'));
    for (const id of new Set([...STYLES, ...PRINCIPLES].map(x => x.ref))) {
      const r = refs[id]; assert.ok(r, `${id}: not in refs.json`);
      const src = r.src.includes('/') ? r.src : `assets/ref/${r.src}`;
      assert.ok(existsSync(at(src)), `${id}: ${src} is missing`);
      assert.ok(r.w > 0 && r.h > 0 && r.alt, `${id}: size or description missing`);
      assert.ok(r.focus?.length === 2 && r.focus.every(v => v >= 0 && v <= 1), `${id}: focus must be two fractions`);
      assert.ok(r.author && r.license && r.source, `${id}: credit is incomplete`);
    }
  });
  test('every guide has its own photo, framed for that guide', () => {
    const refs = JSON.parse(readFileSync(at('assets/ref/refs.json'), 'utf8')), used = new Map();
    for (const s of STYLES) for (const o of s.overlays) {
      const id = photoFor(s, o), r = refs[id]; assert.equal(id, s.shots[o]); assert.ok(r && existsSync(at(`assets/ref/${id}.jpg`)), `${s.id}, ${o}: no photo`);
      assert.ok(!used.has(id), `${id} is used for both ${used.get(id)} and ${s.id}, ${o}`); used.set(id, `${s.id}, ${o}`);
      assert.ok(r.note, `${id}: no note on what to look at`);
      if (['centre', 'symmetry', 'plate', 'glass'].includes(o)) assert.ok(Math.abs(r.focus[0] - .5) < .09, `${id}: the subject is not in the middle`);
      if (o === 'spiral') assert.ok(targets(o, bestFlip(r.focus)).some(t => Math.hypot(t[0] - r.focus[0], t[1] - r.focus[1]) < .2), `${id}: the subject is not in the curl`);
      if (o === 'thirds' || o === 'phi') assert.ok([1 / 3, 2 / 3].some(v => Math.abs(v - r.horizon) < .05) || targets(o).some(t => Math.abs(t[0] - r.focus[0]) < .09 || Math.abs(t[1] - r.focus[1]) < .09), `${id}: the subject is not near a line`);
    }
  });
  test('every kind opens with its own guide, and outlines stay with their kind', async () => {
    const { ANY } = await import('../js/data/styles.js'), first = [ANY, ...STYLES].map(s => s.overlays[0]);
    assert.equal(new Set(first).size, first.length, `the same guide twice: ${first.filter((o, i) => first.indexOf(o) !== i)}`);
    for (const s of [ANY, ...STYLES]) for (const o of guidesFor(s.overlays)) assert.ok(!OVERLAYS[o].only || s.overlays.includes(o), `${s.id}: ${o}`);
  });
  test('icons used in the code exist', () => {
    for (const f of only('js', /\.js$/)) for (const m of readFileSync(at(f), 'utf8').matchAll(/\b(?:icon|iconBtn)\('([\w-]+)'/g)) assert.ok(ICONS[m[1]], `${f}: icon ${m[1]}`);
  });
}
