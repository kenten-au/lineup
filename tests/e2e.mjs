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
const errors = [], outside = [];
// On a busy computer: SLOW=4 waits four times as long, ONLY=shoot runs one journey.
const SLOW = +process.env.SLOW || 1, ONLY = process.env.ONLY, T = 12000 * SLOW;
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
  if (ONLY && name !== ONLY && name !== 'whole app') return;
  for (const [what, fn] of steps) { try { await fn(); console.log(`ok   ${name}: ${what}`); } catch (e) { console.error(`FAIL ${name}: ${what}\n${e.message}`); process.exitCode = 1; return; } }
}
// Opening a library that isn't there yet would create an empty one, so look first.
const library = page => page.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'lineup') ? new Promise((res, rej) => { const q = indexedDB.open('lineup'); q.onerror = () => rej(q.error); q.onsuccess = () => { const a = q.result.transaction('photos').objectStore('photos').getAll(); a.onsuccess = () => { q.result.close(); res(a.result.map(p => ({ id: p.id, source: p.source, size: p.blob.size, w: p.w, h: p.h, styleId: p.styleId, exposure: p.edited?.light?.delta?.exposure, look: p.edited?.light?.look, edited: p.edited && [p.edited.w, p.edited.h] }))); }; }; }) : []);
async function until(fn, what) { const end = Date.now() + T; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise(r => setTimeout(r, 150)); } }

const sign = page => page.locator('.cam-signs').getAttribute('data-sign');
/** The person moves the phone a little the way the arrow points. */
const follow = page => page.evaluate(() => { const t = parseFloat(document.querySelector('.cam-arrow').style.getPropertyValue('--turn')) * Math.PI / 180; W.x += Math.cos(t) * .04; W.y += Math.sin(t) * .04; });
const live = page => page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);

/** A pretend place: an example photo is the world, and the phone sees a window of it that moves when the phone does. */
const place = () => {
  localStorage.getItem('stay') || localStorage.setItem('lineup.settings', '{"welcomed":true,"auto":false,"autoByChoice":true}'); localStorage.setItem('stay', 1);
  const W = window.W = { x: .1, y: .45, away: 3.2, zoom: 1 }, im = new Image(), c = document.createElement('canvas'), g = c.getContext('2d'); im.src = 'assets/ref/portrait.jpg'; c.width = 810; c.height = 1080;
  setInterval(() => { if (!im.width) return; const k = W.zoom / W.away * Math.max(810 / im.width, 1080 / im.height); g.fillStyle = '#8a8f92'; g.fillRect(0, 0, 810, 1080); g.drawImage(im, 405 - W.x * im.width * k, 540 - W.y * im.height * k, im.width * k, im.height * k); }, 60);
  MediaDevices.prototype.getUserMedia = async () => { const s = c.captureStream(15), t = s.getVideoTracks()[0]; t.getCapabilities = () => ({ zoom: { min: .5, max: 5 } }); t.getSettings = () => ({ facingMode: 'environment', zoom: W.zoom }); t.applyConstraints = async q => { W.zoom = q?.advanced?.[0]?.zoom || W.zoom; }; return s; };
  delete window.ImageCapture; Navigator.prototype.canShare = () => true; Navigator.prototype.share = async q => { window.sent = q.files.length; };
};
const [a, b, c, d] = await Promise.all([open(false), open(true), open(true), open(true)]);
await d.addInitScript(place);
await Promise.all([
  journey('shoot', [
    ['the first time, one tap asks for everything, then the app asks what you are taking', async () => {
      // Like an iPhone: motion needs a tap, and both questions are noted down in the order they come.
      await a.addInitScript(() => { const real = MediaDevices.prototype.getUserMedia; window.opened = []; MediaDevices.prototype.getUserMedia = function (q) { window.opened.push('camera'); return real.call(this, q); };
        if (!localStorage.getItem('android')) { const q = Permissions.prototype.query; Permissions.prototype.query = function (d) { return d.name === 'gyroscope' ? Promise.reject(new TypeError()) : q.call(this, d); }; }
        if (!localStorage.getItem('android')) DeviceOrientationEvent.requestPermission = async () => { if (!navigator.userActivation.isActive) throw new Error('needs a tap'); window.opened.push('motion'); return localStorage.getItem('refuse') ? 'denied' : 'granted'; }; });
      await a.goto(base); await a.waitForURL(/#\/camera$/); const begin = a.getByRole('button', { name: 'Start', exact: true }); await begin.waitFor(); await a.waitForTimeout(500);
      assert.deepEqual(await a.evaluate(() => window.opened), [], 'nothing is asked before the tap'); await begin.click(); const ask = a.getByRole('dialog', { name: 'What are you taking?' }); await ask.waitFor(); await live(a);
      assert.deepEqual(await a.evaluate(() => window.opened), ['motion', 'camera']); await ask.getByRole('button', { name: 'Food', exact: true }).click(); await a.waitForURL(/#\/camera\/food/); await live(a); await a.locator('.cam-shutter:enabled').waitFor();
      await a.getByRole('button', { name: 'More camera controls' }).click(); assert.deepEqual(await a.evaluate(() => window.opened), ['motion', 'camera'], 'nothing is asked again, and the camera stays on for the next kind');
    }],
    ['someone who refuses motion is not asked at every opening', async () => {
      await a.evaluate(() => localStorage.setItem('refuse', 1)); await a.goto(base + '?no'); await a.getByRole('button', { name: 'Start', exact: true }).click(); await live(a); assert.deepEqual(await a.evaluate(() => window.opened), ['motion', 'camera']);
      await a.goto(base + '?no2'); await live(a); assert.deepEqual(await a.evaluate(() => window.opened), ['camera']);
      await a.evaluate(() => { localStorage.setItem('android', 1); localStorage.removeItem('refuse'); const s = JSON.parse(localStorage.getItem('lineup.settings')); localStorage.setItem('lineup.settings', JSON.stringify({ ...s, motionNo: false })); });
    }],
    ['after that it opens straight on the camera', async () => {
      await a.evaluate(() => localStorage.removeItem('lineup.last')); await a.goto(base + '?again'); await a.waitForURL(/#\/camera$/); await live(a); assert.equal(await a.locator('dialog[open]').count(), 0); assert.equal(await a.getByRole('button', { name: 'Get started' }).count(), 0);
      for (const name of ['Menu', 'How to take this photo', 'Take photo', 'Auto shoot. Takes the photo when it is lined up', 'Switch between back and front camera']) await a.getByRole('button', { name, exact: true }).waitFor();
      assert.equal(await a.getByRole('button', { name: /^Auto shoot/ }).getAttribute('aria-pressed'), 'false', 'Auto is off at first');
    }],
    ['how to is one tap away', async () => {
      await a.getByRole('button', { name: 'How to take this photo' }).click(); await a.getByText('What the signs mean').waitFor(); await a.keyboard.press('Escape'); await a.locator('dialog[open]').waitFor({ state: 'detached' });
    }],
    ['a selfie uses the front camera', async () => {
      await a.evaluate(() => { const real = MediaDevices.prototype.getUserMedia; window.asked = []; MediaDevices.prototype.getUserMedia = function (q) { window.asked.push(JSON.stringify(q)); return real.call(this, q); }; });
      await a.locator('.cam-kind.cam-pulse').waitFor(); await a.getByRole('button', { name: /^What are you taking/ }).click(); await a.locator('dialog').getByRole('button', { name: 'Selfie' }).click(); await a.waitForURL(/#\/camera\/selfie/);
      await a.getByRole('button', { name: /^Kind of picture: Selfie/ }).waitFor(); await until(async () => /user/.test((await a.evaluate(() => window.asked)).join()), 'the front camera'); await live(a);
    }],
    ['the menu on the camera has the occasions too', async () => {
      assert.equal(await a.locator('.cam-pulse').count(), 0, 'once found, the button stays calm'); await a.getByRole('button', { name: /^Kind of picture/ }).click(); assert.equal(await a.locator('.cam-sets li').count(), 6);
    }],
    ['an occasion ends in a finished post, without choosing anything', async () => {
      await a.getByRole('link', { name: 'Eating out' }).click(); await a.getByRole('button', { name: 'Start', exact: true }).click(); const video = () => live(a);
      for (const next of [/^Next: the drinks/, /^Next: the whole table/]) {
        await video(); await a.waitForTimeout(700); assert.equal(await a.getByRole('button', { name: /^(Timer|Level|Brightness)/ }).count(), 0, 'extra controls stay out of the way');
        await a.getByRole('button', { name: 'Take photo' }).click(); const go = a.getByRole('button', { name: next }); await go.waitFor(); if (/drinks/.test(next)) await go.click(); else await a.getByRole('link', { name: 'Finish here' }).click();
      }
      await a.getByRole('heading', { name: 'Your post is ready' }).waitFor({ timeout: 60000 * SLOW }); assert.equal(await a.locator('.st-show canvas').count(), 2);
      const shots = await library(a); assert.equal(shots.length, 2); assert.ok(shots.every(p => p.look === 'clean' && p.size > 0));
      await a.evaluate(() => { navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files.length; }; });
      await a.getByRole('button', { name: 'Save to my phone' }).click(); await a.getByRole('button', { name: /save \d+ photos?/i }).click(); await a.waitForFunction(() => window.shared === 2);
    }],
    ['a shot style opens the camera and stores the photo', async () => {
      await a.goto(base + '?a#/shot/landscape'); await a.getByText('Try this shot').click();
      await live(a); await a.waitForTimeout(800);
      await a.getByRole('button', { name: /take (a )?photo|shutter/i }).first().click(); await a.waitForURL(/#\/photo\//);
      const p = (await library(a)).find(q => q.styleId === 'landscape'); assert.equal(p.source, 'camera'); assert.ok(p.w > 0 && p.size > 0);
    }],
    ['brightness is easy to turn down, and the photo gets it', async () => {
      await a.goto(base + '?b#/camera/drama'); await live(a); await a.waitForTimeout(800);
      const f = await a.locator('.cam-finder').boundingBox(), x = f.x + f.width / 2, y = f.y + f.height * .4; assert.ok(f.width >= 430, `the picture is only ${f.width} px wide`);
      await a.mouse.click(x, y); await a.locator('.cam-dot').waitFor({ state: 'attached' }); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, y + 15); await a.mouse.up(); assert.equal(await a.locator('[aria-label="Brightness: automatic"]').count(), 1, 'a finger that slips must not change the brightness');
      const drag = async dy => { const d = await a.locator('.cam-dot').boundingBox(), X = d.x + d.width / 2, Y = d.y + d.height / 2; await a.mouse.move(X, Y); await a.mouse.down(); await a.mouse.move(X, Y + dy, { steps: 8 }); await a.mouse.up(); };
      await drag(-150); await a.getByRole('button', { name: /^Brightness: \+/ }).waitFor(); await a.mouse.click(x, y); await a.getByRole('button', { name: /^Brightness: \+/ }).waitFor({ state: 'detached' });   // the next tap undoes it
      await drag(190);
      await a.getByRole('button', { name: /^Brightness: \u2212/ }).click(); assert.ok(+(await a.getByRole('slider', { name: 'Brightness' }).inputValue()) < -.5);
      await a.getByRole('button', { name: /take (a )?photo|shutter/i }).first().click(); await a.waitForURL(/#\/photo\//);
      const p = await until(async () => (await library(a)).find(q => q.styleId === 'drama' && q.exposure), 'the darker version'); assert.ok(p.exposure < -20 && p.size > 0);
    }],
    ['feedback appears after the shot', () => a.getByRole('button', { name: 'Keep it' }).waitFor()],
    ['share and save hand over the full photo', async () => {
      const [id, size] = await a.evaluate(async () => { const id = location.hash.match(/photo\/([^?]+)/)[1], { getPhoto, current } = await import(new URL('js/store.js', location.href.split('#')[0]).href); return [id, current(await getPhoto(id)).blob.size]; }); assert.ok(id);
      await a.evaluate(() => { window.sent = []; navigator.share = async d => { window.sent.push(...d.files.map(f => [f.type, f.size])); }; });
      if (!await a.getByRole('button', { name: 'Share', exact: true }).count()) { await a.evaluate(() => { Navigator.prototype.canShare = () => true; }); await a.evaluate(i => { location.hash = '#/photos'; setTimeout(() => { location.hash = `#/photo/${i}?fresh=1`; }, 300); }, id); }
      await a.getByRole('button', { name: 'Share', exact: true }).click(); await a.waitForFunction(() => window.sent.length === 1); await a.getByText(/^Saved or shared/).waitFor(); await a.getByRole('button', { name: 'Save to phone' }).click(); await a.waitForFunction(() => window.sent.length === 2);
      assert.deepEqual(await a.evaluate(() => window.sent), [['image/jpeg', size], ['image/jpeg', size]]); await a.getByRole('button', { name: 'Keep it' }).waitFor();
    }],
    ['light and color works right after the shot', async () => {
      const buttons = ['Share', 'Save to phone', 'Light and color', 'Crop', 'Try again', 'Keep it'], big = a.viewportSize();
      await a.setViewportSize({ width: 375, height: 553 }); await a.evaluate(async () => (await import(new URL('js/ui.js', location.href.split('#')[0]).href)).toast('Saved from the live view at 1080 x 1440. Your camera app gives more detail.', { ms: 8000 }));
      await a.locator('.toast', { hasText: 'live view' }).waitFor(); await a.waitForTimeout(300);
      for (const name of buttons) assert.ok(await a.locator('.ph-one').getByText(name, { exact: true }).first().evaluate(e => { const x = e.closest('a,button') || e, r = x.getBoundingClientRect(); return [r.top + 4, r.bottom - 4].every(y => x.contains(document.elementFromPoint(r.left + r.width / 2, y))); }), name + ' is covered by something');
      await a.setViewportSize(big); await a.getByRole('button', { name: 'Light and color' }).click(); const d = a.locator('dialog.dv'); await d.getByRole('button', { name: 'Clean' }).click(); await d.getByRole('button', { name: 'Done' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 * SLOW });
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
      const look = b.locator('dialog.dv').getByRole('button', { name: 'Soft' }); await look.click(); await b.getByRole('button', { name: 'Done' }).click(); await b.locator('dialog.dv').waitFor({ state: 'detached', timeout: 60000 * SLOW });   // finding the subject is slow without a graphics chip
      const p = await until(async () => (await library(b)).find(q => q.id === first.id && q.look), 'the edited version'); assert.equal(p.look, 'soft'); assert.equal(p.size, first.size); assert.deepEqual(p.edited, [first.w, first.h]);
    }],
    ['the chosen look is outlined when the editor opens again', async () => {
      const [first] = await library(b), d = b.locator('dialog.dv'), on = d.locator('.dv-looks [aria-pressed=true]');
      for (const [n, strength] of [['g', null], ['h', '70'], ['i', null]]) {
        await b.goto(base + `?${n}#/photo/` + first.id); await b.getByRole('button', { name: 'Light and color' }).click(); await on.waitFor();
        assert.deepEqual(await on.allInnerTexts(), ['Soft portrait']); assert.equal(await d.getByRole('button', { name: 'Last used' }).count(), 0);
        assert.ok(await on.evaluate(e => { const a = e.getBoundingClientRect(), r = e.parentElement.getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1; }), 'the chosen look is in view');
        if (strength) { await d.getByRole('slider', { name: 'Strength' }).fill(strength); await d.getByRole('button', { name: 'Done' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 * SLOW }); }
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
    await d.goto(base + '#/camera/portrait');     await d.waitForFunction(() => document.querySelector('.cam-signs')?.dataset.sign === 'arrow', null, { timeout: 40000 * SLOW });
    assert.ok((await d.locator('.cam-say').boundingBox()).width <= 1, 'the sentence is hidden'); assert.match(await d.locator('.cam-say').textContent(), /^Move the phone right/);
    let moves = 0; for (const end = Date.now() + 25000 * SLOW; await sign(d) !== 'ok'; await d.waitForTimeout(200)) {
      assert.ok(Date.now() < end, 'never got to a good photo');
      if (await sign(d) === 'arrow') { moves++; await follow(d); }
    }
    assert.equal(await d.locator('.cam-word').innerText(), 'Ready');
    assert.ok(moves > 0 && await d.evaluate(() => W.x) > .15); assert.match(await d.getByRole('button', { name: 'Take photo' }).getAttribute('class'), /cam-ready/);
  }], ['auto detect finds out that it is a portrait, and a tap on its answer changes it', async () => {
    await d.goto(base + '#/camera/any'); await d.getByRole('button', { name: /^Looks like: Portrait/ }).waitFor({ timeout: 40000 * SLOW });
    assert.equal(await d.evaluate(() => document.querySelectorAll('.guide-svg path.g').length), 3, 'the outline of a head and shoulders');
    await d.getByRole('button', { name: /^Looks like/ }).click(); await d.locator('dialog').getByRole('button', { name: 'Portrait', exact: true }).click(); await d.waitForURL(/#\/camera\/portrait/); await d.getByRole('button', { name: /^Kind of picture: Portrait/ }).waitFor();
  }], ['auto waits while the picture is wrong, then takes one photo by itself', async () => {
    const wrong = () => d.evaluate(() => { W.x = .1; W.y = .45; }); await wrong(); await d.waitForFunction(() => document.querySelector('.cam-signs')?.dataset.sign === 'arrow');
    await d.getByRole('button', { name: /^Auto shoot/ }).click(); await d.waitForTimeout(3500); assert.equal((await library(d)).length, 0, 'it fired too early');
    for (const end = Date.now() + 30000 * SLOW; !(await library(d)).length; await d.waitForTimeout(250)) {
      assert.ok(Date.now() < end, 'it never fired');
      if (await sign(d) === 'arrow') await follow(d);
    }
    assert.match(d.url(), /#\/camera\/portrait/, 'it stays in the camera'); await d.locator('.cam-share').click(); await d.waitForFunction(() => window.sent === 1); await d.waitForTimeout(4000); assert.equal((await library(d)).length, 1, 'the same picture is taken once');
  }], ['with auto on, the button still works', async () => {
    await d.evaluate(() => { W.x = .1; W.y = .45; }); await d.getByRole('button', { name: 'Take photo' }).click(); await until(async () => (await library(d)).length === 2, 'the photo');
  }], ['auto shoot zooms by itself for someone near or far, and leaves a chosen zoom alone', async () => {
    for (const [n, away, zoom] of [['j', 6.4, 5], ['k', 1.6, 1]]) {
      const had = (await library(d)).length; await d.goto(base + `?${n}#/camera/portrait`); await d.evaluate(v => { W.away = v; W.x = .44; W.y = .42; }, away);
      await until(async () => await d.evaluate(() => W.zoom) === zoom, `${zoom}x`); await until(async () => { if (await sign(d) === 'arrow') await follow(d); return (await library(d)).length > had; }, 'the photo'); assert.equal(await d.evaluate(() => W.zoom), zoom);
    }
    await d.goto(base + '?l#/camera/portrait'); await live(d); await d.evaluate(() => { W.x = .44; W.y = .42; W.away = 6.4; }); await d.getByRole('button', { name: 'Zoom 1 times' }).click(); await d.waitForTimeout(5000); assert.equal(await d.evaluate(() => W.zoom), 1);
  }], ['no way of holding the phone brings up a prompt about it', async () => {
    await d.goto(base + '?h#/camera/portrait'); await d.waitForFunction(() => document.querySelector('.cam-signs')?.dataset.sign === 'arrow', null, { timeout: 40000 * SLOW });
    await d.evaluate(() => { window.said = new Set(); setInterval(() => { window.said.add(document.querySelector('.cam-word')?.textContent + '|' + document.querySelector('.cam-say')?.textContent); }, 40); window.hold = (beta, gamma) => { clearInterval(window.held); window.held = setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma })), 50); }; });
    for (const [b, g] of [[90, 0], [60, 25], [45, -40], [130, 10], [30, 0]]) { await d.evaluate(([b, g]) => hold(b, g), [b, g]); await d.waitForTimeout(1300); }
    const said = (await d.evaluate(() => [...window.said])).join('\n'); assert.match(said, /Move the phone right/, 'the coach is awake'); assert.doesNotMatch(said, /turn the phone|tilt|upright|rotate|flat|side of the phone/i);
  }], ['held sideways with rotation lock on, the photo is saved the right way up', async () => {
    const had = (await library(d)).length; await d.evaluate(() => hold(0, -89)); await d.waitForTimeout(2600 * Math.min(SLOW, 2)); assert.equal(await sign(d), '', 'no arrows');
    const from = (await library(d)).length; assert.ok(from <= had + 1); await d.getByRole('button', { name: 'Take photo' }).click(); const p = await until(async () => { const l = await library(d); return l.length > from && l.find(p => p.w > p.h); }, 'a wide photo'); assert.deepEqual([p.w, p.h], [1080, 810]);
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
