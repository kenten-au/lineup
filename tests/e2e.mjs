// Walks the real app in a browser with a simulated camera: first run, coaching, following the arrow, capture, feedback, layout, export, offline.
// The journeys don't depend on each other, so they run at the same time in separate browser profiles.
// Run: npm install && npx playwright install chromium && npm run e2e
import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const ROOT = path.resolve(import.meta.dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Served under /lineup/, the way GitHub Pages does it.
const server = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/lineup\/?/, '/').replace(/\/$/, '/index.html')); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/lineup/`;
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [], outside = [], T = 12000;
async function open(welcomed) {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true, permissions: ['camera'], acceptDownloads: true });
  if (welcomed) await ctx.addInitScript(() => localStorage.getItem('lineup.settings') || localStorage.setItem('lineup.settings', '{"welcomed":true}'));
  // Libraries that phone home once a minute would slip past a short test, so their timer runs every half second here.
  await ctx.addInitScript(() => { const real = window.setInterval; window.setInterval = (f, ms, ...rest) => real(f, ms === 6e4 ? 500 : ms, ...rest); });
  const page = await ctx.newPage(); page.setDefaultTimeout(T);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/^INFO:/.test(m.text()) && errors.push(m.text()));
  page.on('request', r => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
  return page;
}
/** Steps inside one journey depend on each other, so a failure ends that journey only. */
async function journey(name, steps) {
  for (const [what, fn] of steps) { try { await fn(); console.log(`ok   ${name}: ${what}`); } catch (e) { console.error(`FAIL ${name}: ${what}\n${e.message}`); process.exitCode = 1; return; } }
}
const library = page => page.evaluate(() => new Promise((res, rej) => { const q = indexedDB.open('lineup'); q.onerror = () => rej(q.error); q.onsuccess = () => { const a = q.result.transaction('photos').objectStore('photos').getAll(); a.onsuccess = () => { q.result.close(); res(a.result.map(p => ({ id: p.id, source: p.source, size: p.blob.size, w: p.w, h: p.h, styleId: p.styleId, exposure: p.edited?.light?.delta?.exposure, look: p.edited?.light?.look, edited: p.edited && [p.edited.w, p.edited.h] }))); }; }; }));
async function until(fn, what) { const end = Date.now() + T; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise(r => setTimeout(r, 150)); } }

/** A pretend place: an example photo is the world, and the phone sees a window of it that moves when the phone does. */
const place = () => {
  localStorage.setItem('lineup.settings', '{"welcomed":true,"coachBefore":false}');
  const W = window.W = { x: .1, y: .45, away: 3.2, zoom: 1 }, im = new Image(), c = document.createElement('canvas'), g = c.getContext('2d'); im.src = 'assets/ref/portrait.jpg'; c.width = 810; c.height = 1080;
  setInterval(() => { if (!im.width) return; const k = W.zoom / W.away * Math.max(810 / im.width, 1080 / im.height); g.fillStyle = '#8a8f92'; g.fillRect(0, 0, 810, 1080); g.drawImage(im, 405 - W.x * im.width * k, 540 - W.y * im.height * k, im.width * k, im.height * k); }, 60);
  MediaDevices.prototype.getUserMedia = async () => { const s = c.captureStream(15), t = s.getVideoTracks()[0]; t.getCapabilities = () => ({ zoom: { min: .5, max: 5 } }); t.getSettings = () => ({ facingMode: 'environment', zoom: W.zoom }); t.applyConstraints = async q => { W.zoom = q?.advanced?.[0]?.zoom || W.zoom; }; return s; };
  delete window.ImageCapture;
};
const [a, b, c, d] = await Promise.all([open(false), open(true), open(true), open(true)]);
await d.addInitScript(place);
await Promise.all([
  journey('shoot', [
    ['the first screen leads straight to the occasions', async () => {
      await a.goto(base); await a.getByRole('button', { name: 'Get started' }).click(); await a.waitForURL(/#\/shoot/); await a.getByRole('link', { name: 'Eating out' }).waitFor();
      assert.equal(await a.locator('.gd-moments li').count(), 6); assert.ok(await a.locator('.gd-moments li').last().evaluate(e => e.getBoundingClientRect().bottom < innerHeight), 'all occasions fit on one screen');
    }],
    ['an occasion ends in a finished post, without choosing anything', async () => {
      await a.getByRole('link', { name: 'Eating out' }).click(); await a.getByRole('button', { name: 'Start', exact: true }).click(); const video = () => a.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
      for (const next of [/^Next: the drinks/, /^Next: the whole table/]) {
        await video(); await a.waitForTimeout(700); assert.equal(await a.getByRole('button', { name: /^(Timer|Level|Brightness)/ }).count(), 0, 'extra controls stay out of the way');
        await a.getByRole('button', { name: 'Take photo' }).click(); const go = a.getByRole('button', { name: next }); await go.waitFor(); if (/drinks/.test(next)) await go.click(); else await a.getByRole('link', { name: 'Finish here' }).click();
      }
      await a.getByRole('heading', { name: 'Your post is ready' }).waitFor({ timeout: 60000 }); assert.equal(await a.locator('.st-show canvas').count(), 2);
      const shots = await library(a); assert.equal(shots.length, 2); assert.ok(shots.every(p => p.look === 'clean' && p.size > 0));
      await a.evaluate(() => { navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files.length; }; });
      await a.getByRole('button', { name: 'Save to my phone' }).click(); await a.getByRole('button', { name: /save \d+ photos?/i }).click(); await a.waitForFunction(() => window.shared === 2);
    }],
    ['a shot style opens the camera and stores the photo', async () => {
      await a.goto(base + '?a#/shot/landscape'); await a.getByText('Try this shot').click(); await a.getByRole('button', { name: /open camera/i }).click();
      await a.waitForFunction(() => document.querySelector('video')?.videoWidth > 0); await a.waitForTimeout(800);
      await a.getByRole('button', { name: /take (a )?photo|shutter/i }).first().click(); await a.waitForURL(/#\/photo\//);
      const p = (await library(a)).find(q => q.styleId === 'landscape'); assert.equal(p.source, 'camera'); assert.ok(p.w > 0 && p.size > 0);
    }],
    ['brightness is easy to turn down, and the photo gets it', async () => {
      await a.goto(base + '?b#/camera/drama'); await a.getByRole('button', { name: /open camera/i }).click(); await a.waitForFunction(() => document.querySelector('video')?.videoWidth > 0); await a.waitForTimeout(800);
      const f = await a.locator('.cam-finder').boundingBox(), x = f.x + f.width / 2, y = f.y + f.height * .4; assert.ok(f.width >= 430, `the picture is only ${f.width} px wide`);
      await a.mouse.click(x, y); await a.locator('.cam-dot').waitFor({ state: 'attached' }); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, y + 130, { steps: 6 }); await a.mouse.up();
      await a.getByRole('button', { name: /^Brightness: \u2212/ }).click(); assert.ok(+(await a.getByRole('slider', { name: 'Brightness' }).inputValue()) < -.5);
      await a.getByRole('button', { name: /take (a )?photo|shutter/i }).first().click(); await a.waitForURL(/#\/photo\//);
      const p = await until(async () => (await library(a)).find(q => q.styleId === 'drama' && q.exposure), 'the darker version'); assert.ok(p.exposure < -20 && p.size > 0);
    }],
    ['feedback appears after the shot', () => a.getByRole('button', { name: 'Keep it' }).waitFor()],
    ['light and color works right after the shot', async () => {
      const buttons = ['Light and color', 'Crop', 'Try again', 'Keep it'], big = a.viewportSize();
      await a.setViewportSize({ width: 375, height: 553 }); await a.evaluate(async () => (await import(new URL('js/ui.js', location.href.split('#')[0]).href)).toast('Saved from the live view at 1080 x 1440. Your camera app gives more detail.', { ms: 8000 }));
      await a.locator('.toast', { hasText: 'live view' }).waitFor(); await a.waitForTimeout(300);
      for (const name of buttons) assert.ok(await a.locator('.ph-one').getByText(name, { exact: true }).first().evaluate(e => { const x = e.closest('a,button') || e, r = x.getBoundingClientRect(); return [r.top + 4, r.bottom - 4].every(y => x.contains(document.elementFromPoint(r.left + r.width / 2, y))); }), name + ' is covered by something');
      await a.setViewportSize(big); await a.getByRole('button', { name: 'Light and color' }).click(); const d = a.locator('dialog.dv'); await d.getByRole('button', { name: 'Clean' }).click(); await d.getByRole('button', { name: 'Done' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 });
      await until(async () => (await library(a)).some(q => q.source === 'camera' && q.look === 'clean'), 'the edited shot');
    }],
  ]),
  journey('create', [
    ['imported photos keep every byte', async () => {
      await b.goto(base + '#/photos'); const files = ['portrait', 'food', 'group', 'street', 'landscape', 'pet'].map(n => path.join(ROOT, `assets/ref/${n}.jpg`));
      const [chooser] = await Promise.all([b.waitForEvent('filechooser'), b.getByRole('button', { name: /import|add photos/i }).first().click()]); await chooser.setFiles(files);
      const got = await until(async () => { const l = await library(b); return l.length === files.length && l; }, 'the import');
      const order = (x, y) => x - y; assert.deepEqual(got.map(p => p.size).sort(order), files.map(f => fs.statSync(f).size).sort(order));
    }],
    ['light and color keeps the original', async () => {
      const [first] = await library(b); await b.goto(base + '?e#/photo/' + first.id); await b.getByRole('button', { name: 'Light and color' }).click();
      const look = b.locator('dialog.dv').getByRole('button', { name: 'Soft' }); await look.click(); await b.getByRole('button', { name: 'Done' }).click(); await b.locator('dialog.dv').waitFor({ state: 'detached', timeout: 60000 });   // finding the subject is slow without a graphics chip
      const p = await until(async () => (await library(b)).find(q => q.id === first.id && q.look), 'the edited version'); assert.equal(p.look, 'soft'); assert.equal(p.size, first.size); assert.deepEqual(p.edited, [first.w, first.h]);
    }],
    ['the chosen look is outlined when the editor opens again', async () => {
      const [first] = await library(b), d = b.locator('dialog.dv'), on = d.locator('.dv-looks [aria-pressed=true]');
      for (const [n, strength] of [['g', null], ['h', '70'], ['i', null]]) {
        await b.goto(base + `?${n}#/photo/` + first.id); await b.getByRole('button', { name: 'Light and color' }).click(); await on.waitFor();
        assert.deepEqual(await on.allInnerTexts(), ['Soft portrait']); assert.equal(await d.getByRole('button', { name: 'Last used' }).count(), 0);
        assert.ok(await on.evaluate(e => { const a = e.getBoundingClientRect(), r = e.parentElement.getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1; }), 'the chosen look is in view');
        if (strength) { await d.getByRole('slider', { name: 'Strength' }).fill(strength); await d.getByRole('button', { name: 'Done' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 }); }
      }
    }],
    ['a layout exports at Instagram size', async () => {
      const ids = (await library(b)).map(p => p.id);
      await b.goto(base + '?c#/create/new?photos=' + ids.join(',')); await b.getByRole('button', { name: 'Use this layout' }).click(); await b.waitForURL(/#\/create\/(?!new)/);
      await b.evaluate(() => { navigator.canShare = () => true; navigator.share = async d => { window.shared = await Promise.all(d.files.map(async f => { const i = await createImageBitmap(f); return [f.name, i.width, i.height]; })); }; });
      await b.getByRole('button', { name: /^save/i }).first().click(); await b.getByRole('button', { name: /save \d+ photos?/i }).click(); await b.waitForFunction(() => window.shared?.length);
      for (const [name, w, h] of await b.evaluate(() => window.shared)) { assert.match(name, /^lineup-\d+/); assert.deepEqual([w, h], [1080, 1350]); }
    }],
  ]),
  journey('aim', [['following only the arrow leads to a good photo', async () => {
    await d.goto(base + '#/camera/portrait'); const signs = d.locator('.cam-signs'), sign = () => signs.getAttribute('data-sign');
    await d.waitForFunction(() => document.querySelector('.cam-signs')?.dataset.sign === 'arrow', null, { timeout: 40000 });
    assert.ok((await d.locator('.cam-say').boundingBox()).width <= 1, 'the sentence is hidden'); assert.match(await d.locator('.cam-say').textContent(), /^Move the phone right/);
    let moves = 0; for (const end = Date.now() + 25000; await sign() !== 'ok'; await d.waitForTimeout(200)) {
      assert.ok(Date.now() < end, 'never got to a good photo');
      if (await sign() === 'arrow') { moves++; await d.evaluate(() => { const t = parseFloat(document.querySelector('.cam-arrow').style.getPropertyValue('--turn')) * Math.PI / 180; W.x += Math.cos(t) * .04; W.y += Math.sin(t) * .04; }); }
    }
    assert.ok(moves > 0 && await d.evaluate(() => W.x) > .15); assert.match(await d.getByRole('button', { name: 'Take photo' }).getAttribute('class'), /cam-ready/);
  }]]),
  journey('screens', [['each guide shows its own photo', async () => {
    await c.goto(base + '?g#/shot/portrait'); const src = () => c.locator('.gd-hero img').getAttribute('src'), seen = new Set([await src()]);
    for (const n of ['Thirds', 'Centre', 'Frame', 'Spiral']) { await c.getByRole('button', { name: n, exact: true }).click(); await until(async () => !seen.has(await src()), `a new photo for ${n}`); seen.add(await src()); }
  }], ...['shoot', 'photos', 'create', 'learn', 'learn/golden-spiral', 'settings', 'shot/portrait', 'shot/drama'].map((r, n) => [r + ' opens', async () => {
    await c.goto(base + `?s${n}#/${r}`); await c.locator('h1').first().waitFor(); assert.equal(await c.getByText("This screen didn't open").count(), 0);
  }])]),
]);
await journey('whole app', [['no errors in the console', () => assert.deepEqual(errors, [])]]);
await journey('whole app', [['nothing is sent to any other site', () => assert.deepEqual(outside, [])]]);
await browser.close(); server.close();
