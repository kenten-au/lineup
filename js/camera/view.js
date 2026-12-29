// The camera: framing guides, live coaching and full-quality capture. Route #/camera/:styleId?mode=handoff&overlay=spiral&flip=1
import { h, icon, iconBtn, toast, sheet, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { STYLES, styleById } from '../data/styles.js';
import { refs } from '../data/refs.js';
import { OVERLAYS, overlaySVG } from '../overlays.js';
import { addPhoto, isQuotaError } from '../store.js';
import { asFile, saveFiles } from '../images.js';
import { loadVision, detect, measure } from '../vision.js';
import { createCoach, flashAdvice, isLevel } from './coach.js';
import { createTracker } from './track.js';
import { createSession } from './session.js';
import { askMotion, motionNeedsTap, watchMotion } from './motion.js';
import { importButton, cameraAppButton, problemScreen } from './problems.js';

const FLASH = { off: ['zap-off', 'Off'], auto: ['zap', 'Auto'], on: ['zap', 'On'] };
const wait = ms => new Promise(r => setTimeout(r, ms));

export async function render(root, { id, query }) {
  const style = styleById(id) || STYLES[0], handoff = query.get('mode') === 'handoff';
  document.body.classList.add('immersive', 'cam-on');
  const S = {
    gone: false, overlay: OVERLAYS[query.get('overlay')] ? query.get('overlay') : style.overlays[0], flip: Number(query.get('flip')) & 3,
    guides: handoff || settings().guides, flash: 'off', timer: settings().timer || (style.coach.steady ? 3 : 0),
    tray: 'zoom', ghost: false, ghostAlpha: .4, tap: null, burst: false, shooting: false, vision: null, stopTimer: null, target: null, light: null, lastPhoto: null, opened: false,
  };
  const ref = new URL(`../../assets/ref/${style.ref}.jpg`, import.meta.url).href;
  const bin = [], on = (t, e, f, o) => { t.addEventListener(e, f, o); bin.push(() => t.removeEventListener(e, f, o)); };
  const app = h('div', { class: 'cam' + (handoff ? ' cam-handoff' : '') });
  root.append(app);
  let refInfo = null; refs().then(r => { refInfo = r?.[style.ref] || null; for (const i of app.querySelectorAll('img[data-ref]')) i.alt = refAlt(); });
  const refAlt = () => refInfo?.alt || `Example of a ${style.name.toLowerCase()} photo`;
  /** The reference photo, or nothing if the file isn't there. */
  const refImg = (cls, gone) => { const i = h('img', { class: cls, alt: refAlt(), src: ref, 'data-ref': '' }); i.addEventListener('error', () => { gone?.(); i.remove(); }); return i; };
  const guideOrder = [...style.overlays, ...Object.keys(OVERLAYS).filter(k => !style.overlays.includes(k))];
  const leave = () => go(`#/shot/${style.id}`);

  // ---------- Live parts ----------
  const video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Live camera view' });
  const session = createSession(video, { onChange: syncCamera, onEnded: () => { if (!document.hidden && !S.gone) reopen(); } });
  const coach = createCoach(style), tracker = createTracker();
  let opening = false, looping = false, needsAsk = false, motion = null, wake = null, loop = 0, ui = null, reopening = false;

  // ---------- Before the camera ----------
  function briefing() {
    const skip = h('input', { type: 'checkbox' });
    app.replaceChildren(h('div', { class: 'cam-panel cam-brief' },
      h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close the camera', leave)),
      h('h1', {}, style.name),
      h('ol', { class: 'cam-ol' }, style.steps.slice(0, 3).map(s => h('li', {}, s))),
      h('p', { class: 'cam-tip' }, icon('zap'), h('span', {}, style.flashTip)),
      h('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (skip.checked) setSetting('coachBefore', false); start(true); } }, icon('camera'), 'Open camera'),
      h('label', { class: 'cam-check' }, skip, h('span', {}, 'Don\'t show this again'))));
  }
  function desktopFirst() {
    app.replaceChildren(h('div', { class: 'cam-panel' },
      h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close', leave)),
      h('h1', {}, 'Bring in photos from your phone'),
      h('p', {}, 'A computer is best for choosing and laying out photos. Take them on your phone, then import them here.'),
      h('div', { class: 'stack tight' }, importButton(style.id, { label: 'Import photos', cls: 'btn primary wide' }),
        h('button', { type: 'button', class: 'btn wide', onclick: () => start(true) }, icon('camera'), 'Use this computer\'s webcam'))));
  }
  function handoffSetup() {
    const print = h('div', { class: 'cam-setup-print' }), draw = () => { print.querySelector('svg')?.remove(); print.append(overlaySVG(S.overlay, { ratio: .75, flip: S.flip })); flip.hidden = !OVERLAYS[S.overlay].flips; };
    const flip = h('button', { type: 'button', class: 'chip', onclick: () => { S.flip = (S.flip + 1) % OVERLAYS[S.overlay].flips; draw(); } }, icon('flip-horizontal'), 'Flip');
    const chips = guideOrder.map(k => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === S.overlay), onclick: e => { S.overlay = k; S.flip = 0; for (const c of chips) c.setAttribute('aria-pressed', String(c === e.currentTarget)); draw(); } }, OVERLAYS[k].short));
    print.append(refImg('', () => print.classList.add('cam-noref')));
    app.replaceChildren(h('div', { class: 'cam-panel' },
      h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close', leave)),
      h('h1', {}, 'Set up your photo'), h('p', {}, 'Pick how you want it framed. The person holding the phone will see one instruction at a time.'),
      print, h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide' }, flip, chips),
      h('button', { type: 'button', class: 'btn primary wide', onclick: () => start(true) }, icon('users'), 'Hand over the phone'),
      h('p', { class: 'small quiet' }, 'Allow the camera first if your phone asks, then pass it on.')));
    draw();
  }

  // ---------- Opening ----------
  async function start(tapped = false) {
    if (tapped) { unlockVoice(); if (settings().level || settings().coachLive) await askMotion(); }
    if (S.gone) return;
    drawCamera();
    startMotion();   // already allowed earlier: readings simply arrive
    needsAsk = !tapped && motionNeedsTap() && settings().level; ui.levelAsk.hidden = !needsAsk; drawTools();
    await openCamera(style.zoom);
  }
  async function openCamera(zoom) {
    ui.say.textContent = 'Opening the camera'; ui.shutter.disabled = true; opening = true;
    try {
      const ok = await session.open(session.facing, zoom);
      if (S.gone || document.hidden) return session.close();
      if (!ok) return;
    } catch (e) { console.warn(e); if (!S.gone) { stopLoop(); session.close(); ui = null; app.replaceChildren(problemScreen(e, style.id, () => start(true))); } return; }
    finally { opening = false; }
    S.opened = true; ui.shutter.disabled = false; shown = ''; ui.say.textContent = helping() ? style.steps[0] : '';
    coach.reset(); keepAwake(); startLoop();
  }
  async function reopen() {
    if (reopening || opening || S.gone || !ui || session.busy) return;
    reopening = true; try { await openCamera(session.zoom); } finally { reopening = false; }
  }
  /** Back from another app, or a photo has just finished: make sure the live view and the coach are running. */
  function resume() { if (S.gone || !ui || document.hidden || opening || handoffDone()) return; if (!session.live) reopen(); else if (!looping) startLoop(); }
  async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); if (S.gone) wake?.release(); } catch { /* low battery mode */ } }
  function startMotion() { motion ||= watchMotion(() => session.selfie, drawLevel); }

  // ---------- Camera screen ----------
  function drawCamera() {
    const guide = h('div', { class: 'cam-guide' }), ghost = h('div', { class: 'cam-ghost', hidden: true }), level = h('div', { class: 'cam-level', hidden: true, 'aria-hidden': 'true' }, h('i', { class: 'cam-level-fix' }), h('i', { class: 'cam-level-line' }), h('span', {}));
    const dot = h('i', { class: 'cam-dot', hidden: true }), count = h('div', { class: 'cam-count', hidden: true, role: 'timer' }), blink = h('i', { class: 'cam-blink' });
    const finder = h('div', { class: 'cam-finder' }, video, ghost, guide, level, dot, count, blink);
    const say = h('p', { class: 'cam-say', role: 'status', 'aria-live': 'polite' });
    const shutter = h('button', { type: 'button', class: 'cam-shutter', 'aria-label': 'Take photo', onclick: press }, h('i'));
    const tray = h('div', { class: 'cam-tray' }), thumb = h('a', { class: 'cam-thumb', hidden: true });
    const levelAsk = h('button', { type: 'button', class: 'chip cam-ask', hidden: true, onclick: async () => { levelAsk.hidden = true; needsAsk = false; if (await askMotion()) startMotion(); else toast('The level stays off. You can allow motion next time you open the camera.'); drawTools(); } }, icon('ruler'), 'Turn on level');
    ui = { guide, ghost, level, dot, count, blink, finder, say, shutter, tray, thumb, levelAsk, tools: h('div', { class: 'cam-tools' }), side: h('div', { class: 'cam-side' }) };
    ui.stage = h('div', { class: 'cam-stage' }, finder);
    if (handoff) {
      ui.burst = h('button', { type: 'button', class: 'cam-burst', 'aria-pressed': 'false', onclick: e => { S.burst = !S.burst; e.currentTarget.setAttribute('aria-pressed', String(S.burst)); } }, 'Take 3');
      ui.tools.append(iconBtn('x', 'Stop and close the camera', leave));
      const small = h('div', { class: 'cam-likethis' }, refImg('', () => { small.classList.add('cam-none'); }), h('span', {}, 'Like this'));
      ui.side.append(tray, h('div', { class: 'cam-controls' }, small, shutter, ui.burst)); tray.append(levelAsk); tray.classList.add('cam-tray-off');
    } else {
      ui.guideBtn = iconBtn('grid-3x3', 'Guides', () => openTray('guide'), { 'aria-expanded': 'false' });
      ui.refBtn = iconBtn('images', 'Example photo', () => openTray('ref'), { 'aria-expanded': 'false' });
      ui.flipBtn = iconBtn('switch-camera', 'Switch between back and front camera', switchCamera);
      ui.flashBtn = h('button', { type: 'button', class: 'cam-tool', hidden: true, onclick: nextFlash });
      ui.timerBtn = h('button', { type: 'button', class: 'cam-tool', onclick: () => { S.timer = { 0: 3, 3: 10 }[S.timer] || 0; setSetting('timer', S.timer); drawTools(); } });
      ui.levelBtn = h('button', { type: 'button', class: 'cam-tool', onclick: async () => { if (needsAsk) return levelAsk.click(); const v = !settings().level; setSetting('level', v); drawTools(); if (v && await askMotion()) { startMotion(); ui.levelAsk.hidden = true; await wait(1200); if (!S.gone && !motion.working) toast('This device has no motion sensor, so the level can\'t show.'); } if (!v) level.hidden = true; } });
      ui.voiceBtn = h('button', { type: 'button', class: 'cam-tool', onclick: () => { const v = !settings().voice; setSetting('voice', v); if (v) { unlockVoice(); speak('Voice help is on'); } else window.speechSynthesis?.cancel(); drawTools(); } });
      ui.tools.append(iconBtn('x', 'Close the camera', leave), ui.flashBtn, ui.timerBtn, ui.levelBtn, ui.voiceBtn);
      ui.side.append(tray, h('div', { class: 'cam-controls' }, h('div', { class: 'cam-slot' }, thumb), ui.guideBtn, shutter, ui.refBtn, ui.flipBtn));
      const probe = new Image(); probe.onerror = () => { ui?.refBtn && (ui.refBtn.style.visibility = 'hidden'); }; probe.src = ref;
      drawTools();
    }
    app.replaceChildren(ui.tools, say, ui.stage, ui.side);
    gestures(finder); drawGuide(); drawTray();
  }
  function tool(btn, ic, word, label, active) { btn.replaceChildren(icon(ic), h('span', {}, word)); btn.setAttribute('aria-label', label); btn.classList.toggle('cam-active', active); }
  function drawTools() {
    if (!ui?.flashBtn) return;
    ui.flashBtn.hidden = !session.canFlash() || session.facing === 'user';
    tool(ui.flashBtn, FLASH[S.flash][0], FLASH[S.flash][1], `Flash: ${FLASH[S.flash][1].toLowerCase()}`, S.flash !== 'off');
    tool(ui.timerBtn, 'timer', S.timer ? `${S.timer} s` : 'Off', S.timer ? `Timer: ${S.timer} seconds` : 'Timer: off', !!S.timer);
    if (needsAsk) tool(ui.levelBtn, 'ruler', 'Turn on', 'Turn on level', false);
    else tool(ui.levelBtn, 'ruler', settings().level ? 'Level' : 'Off', `Level: ${settings().level ? 'on' : 'off'}`, settings().level);
    tool(ui.voiceBtn, settings().voice ? 'volume-2' : 'volume-x', settings().voice ? 'Voice' : 'Off', `Spoken help: ${settings().voice ? 'on' : 'off'}`, settings().voice);
  }
  function advice() { return flashAdvice(style, { light: S.light, target: S.target, mode: S.flash, selfie: session.facing === 'user' }); }
  function nextFlash() { S.flash = { off: 'auto', auto: 'on', on: 'off' }[S.flash]; drawTools(); note(advice().text); }
  async function switchCamera() {
    if (session.busy || S.shooting || S.stopTimer || opening) return;
    ui.flipBtn.disabled = ui.shutter.disabled = true; const next = session.facing === 'user' ? 'environment' : 'user';
    dropTap(); coach.reset(); S.light = S.target = null;
    try { await session.open(next, next === 'user' ? 1 : style.zoom); if (S.gone || document.hidden) session.close(); }
    catch (e) { console.warn(e); await session.open(next === 'user' ? 'environment' : 'user', style.zoom).catch(() => {}); toast('That camera didn\'t open'); }
    if (ui) ui.flipBtn.disabled = ui.shutter.disabled = false;
  }
  function syncCamera() {
    if (!ui) return;
    const [w, h1] = session.size; if (w && h1) ui.finder.style.setProperty('--ar', String(w / h1));
    video.classList.toggle('cam-mirror', session.selfie && settings().mirrorSelfie);
    drawTools(); if (S.tray === 'zoom') drawTray(); drawGuide();
  }
  on(video, 'resize', syncCamera);

  // ---------- Tray: zoom, guides, example ----------
  function openTray(name) { S.tray = S.tray === name ? 'zoom' : name; drawTray(); }
  function drawTray() {
    if (!ui || handoff) return;
    ui.guideBtn.setAttribute('aria-expanded', String(S.tray === 'guide')); ui.refBtn.setAttribute('aria-expanded', String(S.tray === 'ref'));
    ui.guideBtn.classList.toggle('cam-active', S.guides); ui.refBtn.classList.toggle('cam-active', S.ghost);
    if (S.tray === 'guide') {
      const chip = (label, active, fn) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(active), onclick: () => { const x = ui.tray.querySelector('.chips').scrollLeft; fn(); setSetting('guides', S.guides); drawGuide(); drawTray(); ui.tray.querySelector('.chips').scrollLeft = x; } }, label);
      const flips = OVERLAYS[S.overlay].flips;
      ui.tray.replaceChildren(S.guides && flips ? iconBtn('flip-horizontal', 'Flip the guide', () => { S.flip = (S.flip + 1) % flips; drawGuide(); }) : '', h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide' },
        chip('Off', !S.guides, () => { S.guides = false; }), guideOrder.map(k => chip(OVERLAYS[k].short, S.guides && k === S.overlay, () => { if (k !== S.overlay) S.flip = 0; S.overlay = k; S.guides = true; }))));
    } else if (S.tray === 'ref') {
      const slide = h('input', { type: 'range', min: '10', max: '80', value: String(S.ghostAlpha * 100), 'aria-label': 'How strongly the example shows', disabled: !S.ghost, oninput: e => { S.ghostAlpha = e.target.value / 100; ui.ghost.style.opacity = S.ghostAlpha; } });
      ui.tray.replaceChildren(h('button', { type: 'button', class: 'cam-ref', 'aria-pressed': String(S.ghost), 'aria-label': 'Lay the example over the view', onclick: () => { S.ghost = !S.ghost; if (S.ghost && !ui.ghost.firstChild) ui.ghost.append(refImg('')); ui.ghost.hidden = !S.ghost; ui.ghost.style.opacity = S.ghostAlpha; drawTray(); } }, refImg(''), h('span', {}, S.ghost ? 'Hide' : 'Lay over')), slide);
    } else {
      const z = session.zoomRange, now = session.zoom || 1, stops = z ? [.5, 1, 2, 5].filter(v => v >= z.min - .01 && v <= z.max + .01) : [];
      const best = stops.reduce((a, v) => Math.abs(Math.log(v / now)) < Math.abs(Math.log(a / now)) ? v : a, stops[0]);
      ui.tray.replaceChildren(stops.length > 1 ? '' : ui.levelAsk, stops.length > 1 ? h('div', { class: 'cam-zoom', role: 'group', 'aria-label': 'Zoom' }, stops.map(v => h('button', { type: 'button', 'aria-pressed': String(v === best), 'aria-label': `Zoom ${v} times`, onclick: () => zoomTo(v) }, (v === best ? Math.round(now * 10) / 10 : v) + 'x'))) : '');
    }
  }
  function zoomTo(v) { session.setZoom(v).catch(() => {}).then(() => { if (S.tray === 'zoom') drawTray(); }); if (S.tray === 'zoom') drawTray(); dropTap(); }
  function drawGuide() {
    if (!ui) return;
    const [w, h1] = session.size;
    ui.guide.replaceChildren(S.guides ? overlaySVG(S.overlay, { ratio: w && h1 ? w / h1 : .75, flip: S.flip }) : '');
  }
  function gestures(el) {
    const pts = new Map(); let from = null, moved = false, z0 = 1, many = false;
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } if (pts.size === 1) { moved = many = false; } if (pts.size === 2) { many = true; from = gap(); z0 = session.zoom || 1; } });
    el.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) moved = true; if (pts.size === 2) { p.x = e.clientX; p.y = e.clientY; if (session.zoomRange && !handoff) zoomTo(z0 * gap() / from); } });
    const up = e => { if (pts.delete(e.pointerId) && !pts.size && !moved && !many && e.type === 'pointerup') pick(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  function pick(e) {
    if (!S.opened) return;
    const r = ui.finder.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (video.classList.contains('cam-mirror')) x = 1 - x;
    S.tap = { x, y }; tracker.start(video, x, y); drawDot();
  }
  function dropTap() { S.tap = null; tracker.stop(); drawDot(); }
  function drawDot() { if (!ui) return; ui.dot.hidden = !S.tap; if (S.tap) { ui.dot.style.left = (video.classList.contains('cam-mirror') ? 1 - S.tap.x : S.tap.x) * 100 + '%'; ui.dot.style.top = S.tap.y * 100 + '%'; } }

  // ---------- Level ----------
  let levelOk = false;
  function drawLevel(t) {
    if (!ui || S.gone) return;
    if (needsAsk) { needsAsk = false; ui.levelAsk.hidden = true; drawTools(); }
    const show = settings().level && S.opened && !(t.flat && t.pitch > 0) && !(t.flat && style.coach.pitch === 'level');
    ui.level.hidden = !show; if (!show) return;
    levelOk = isLevel(t, style.coach.strictLevel) || (levelOk && Math.abs(t.flat ? Math.hypot(t.flatX, t.flatY) / 2 : t.roll) < 2);
    ui.level.classList.toggle('cam-flat', t.flat); ui.level.classList.toggle('cam-ok', levelOk);
    const line = ui.level.children[1];
    line.style.transform = t.flat ? `translate(${Math.max(-50, Math.min(50, t.flatX * 2.5))}px,${Math.max(-50, Math.min(50, -t.flatY * 2.5))}px)` : `rotate(${levelOk ? 0 : t.roll}deg)`;
    const text = levelOk ? (t.flat ? 'Flat' : 'Level') : ''; if (ui.level.lastChild.textContent !== text) ui.level.lastChild.textContent = text;
  }

  // ---------- Coaching loop ----------
  /** Someone else is holding the phone: they always get instructions. */
  const helping = () => handoff || settings().coachLive;
  const wantsObjects = ['person', 'pet', 'object'].includes(style.coach.target);
  function startLoop() {
    stopLoop(); looping = true; const mine = loop; let gap = 140, tip = 0, tipAt = -Infinity, seen = true;
    if (S.vision === null && helping() && style.coach.target !== 'none') { S.vision = 'loading'; loadVision({ objects: wantsObjects }).then(() => { S.vision = 'on'; }, e => { console.warn('Live detection is off', e); S.vision = 'failed'; }); }
    const tick = async () => {
      if (mine !== loop || S.gone) return;
      const t0 = performance.now();
      if (!document.hidden && !S.shooting && session.live && video.readyState >= 2) {
        try {
          const live = helping(), found = live && S.vision === 'on' ? await detect(video, { objects: wantsObjects, fine: style.coach.target === 'people' || (!seen && ['face', 'person'].includes(style.coach.target)) }) : { faces: [], objects: [] };
          if (mine !== loop || !ui) return;
          seen = found.faces.length > 0;   // nobody found: the next look searches harder, for a small face far away
          if (S.tap) { const p = tracker.step(video); if (p) S.tap = p; else S.tap = null; drawDot(); }
          const face = [...found.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0], chosen = coach.target?.face;
          S.light = measure(video, chosen && found.faces.length ? found.faces.reduce((a, f) => Math.hypot(f.x - chosen.x, f.y - chosen.y) < Math.hypot(a.x - chosen.x, a.y - chosen.y) ? f : a) : face);
          const see = { ...found, light: S.light, tilt: motion?.tilt || null, shake: motion?.shake ?? null, selfie: session.selfie, tap: S.tap, vision: S.vision === 'on' };
          if (live) {
            const m = coach.update(see, performance.now()); S.target = coach.target;
            if (m?.kind === 'tip' && !handoffDone()) { if (performance.now() - tipAt > 7000) { show({ text: S.vision === 'loading' ? style.steps[0] : style.steps[tip++ % style.steps.length], ok: false, id: 'tip' }); tipAt = performance.now(); } }
            else if (m) { show(m); tipAt = -Infinity; }
          } else show({ text: '', ok: false, id: 'none' });
        } catch (e) { console.warn(e); if (++S.errors > 5) S.vision = 'failed'; }
      }
      const took = performance.now() - t0; gap = Math.min(700, gap * .7 + Math.max(140, took * 2.2) * .3);   // slow phone: look less often
      setTimeout(tick, Math.max(30, gap - took));
    };
    S.errors = 0; tick();
  }
  const stopLoop = () => { loop++; looping = false; };
  const handoffDone = () => !!app.querySelector('.cam-thanks');
  let shown = '', noteUntil = 0;
  /** A short explanation in the instruction line, so nothing covers the picture. */
  function note(text) { noteUntil = performance.now() + 3800; shown = text; ui.say.classList.remove('cam-good'); ui.say.replaceChildren(h('span', {}, text)); }
  function show(m) {
    if (performance.now() < noteUntil) return;
    if (isDesktop()) m = { ...m, text: m.text.replace('the phone', 'the camera') };
    ui.say.classList.toggle('cam-good', !!m.ok); ui.shutter.classList.toggle('cam-ready', !!m.ok);
    if (m.text === shown && ui.say.textContent) return;
    shown = m.text; ui.say.replaceChildren(m.ok ? icon('check') : '', h('span', {}, m.text)); speak(m.text);
  }
  let voiceReady = false, spokeAt = 0;
  function unlockVoice() { if (voiceReady || !window.speechSynthesis) return; voiceReady = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* no voice */ } }
  function speak(text) {
    if (!settings().voice || !voiceReady || !text || S.shooting || performance.now() - spokeAt < 1500) return;
    spokeAt = performance.now(); speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en'; u.rate = 1.05; speechSynthesis.speak(u);
  }
  on(app, 'pointerup', () => { if (settings().voice) unlockVoice(); });

  // ---------- Taking the photo ----------
  async function press() {
    if (S.stopTimer) return S.stopTimer();          // a second tap cancels the countdown
    if (S.shooting || !S.opened || !ui || opening || ui.shutter.disabled) return;
    if (!session.live) return resume();             // paused by a call or another app: a photo now would be black
    if (S.timer && !handoff) {
      let stop = false; S.stopTimer = () => { stop = true; }; ui.shutter.setAttribute('aria-label', 'Cancel the timer'); ui.count.hidden = false;
      const end = performance.now() + S.timer * 1000;
      while (!stop && !S.gone) { const left = Math.ceil((end - performance.now()) / 1000); if (left <= 0) break; if (ui.count.textContent !== String(left)) ui.count.textContent = left; await wait(60); }
      S.stopTimer = null; if (S.gone || !ui) return;
      ui.count.hidden = true; ui.count.textContent = ''; ui.shutter.setAttribute('aria-label', 'Take photo');
      if (stop || document.hidden) return;
    }
    S.shooting = true; const saves = [];
    try {
      const n = handoff && S.burst ? 3 : 1;
      for (let i = 0; i < n && !S.gone; i++) {
        blink();
        const fire = !handoff && S.flash !== 'off' && session.canFlash() && advice().fire;
        ui.shutter.classList.add('cam-busy');
        const shot = await session.capture({ flash: fire });
        saves.push(keep(shot)); if (n > 1 && i < n - 1) await wait(350);
      }
    } catch (e) { console.error(e); if (!S.gone) { toast('That photo didn\'t work. Try once more.'); } }
    const recs = (await Promise.all(saves)).filter(Boolean);
    S.shooting = false; ui?.shutter.classList.remove('cam-busy');
    if (unsaved.length) offerUnsaved();
    resume();
    if (S.gone || !recs.length) return;
    const rec = S.lastPhoto = recs.at(-1);
    if (handoff) return thanks(recs);
    if (settings().coachAfter) return go(`#/photo/${rec.id}?fresh=1`);
    showThumb(rec);
  }
  function blink() { ui.blink.classList.remove('cam-go'); void ui.blink.offsetWidth; ui.blink.classList.add('cam-go'); try { navigator.vibrate?.(12); } catch { /* optional */ } }
  const unsaved = [];
  /** Store the untouched file. If the phone refuses, the photo is offered for saving, never dropped. */
  async function keep(shot) {
    try {
      const rec = await addPhoto(shot.blob, { source: 'camera', styleId: style.id, capture: { method: shot.method, stream: shot.stream, flash: shot.flash } });
      const shape = (a, b) => Math.max(a, b) / Math.min(a, b);
      if (shot.method === 'photo' && !S.gone && Math.abs(shape(rec.w, rec.h) - shape(...shot.stream)) > .04) toast('The photo shows a little more around the edges than the screen did.', { ms: 5000 });
      if (shot.method === 'frame' && !S.gone) toast(`Saved from the live view at ${rec.w} x ${rec.h}. Your camera app gives more detail.`, { ms: 5000 });
      return rec;
    } catch (e) {
      console.error(e); unsaved.push({ file: asFile(shot.blob, `lineup-${Date.now()}-${unsaved.length + 1}`), full: isQuotaError(e) }); return null;
    }
  }
  /** Photos Lineup couldn't store stay on offer until they are saved. Closing the message by accident doesn't lose them. */
  async function offerUnsaved() {
    const files = unsaved.map(u => u.file), full = unsaved.some(u => u.full), many = files.length > 1, it = many ? 'them' : 'it';
    const btn = h('button', { type: 'button', class: 'btn primary wide', onclick: async () => { try { const r = await saveFiles(files); if (r !== 'cancelled') { unsaved.length = 0; s.close(); toast(many ? 'Photos saved to your phone' : 'Photo saved to your phone'); } } catch (err) { toast(err.message); } } }, icon('download'), many ? `Save ${files.length} photos to my phone` : 'Save this photo to my phone');
    const s = sheet(full ? 'Lineup is out of space' : `${many ? 'These photos aren\'t' : 'This photo isn\'t'} in Lineup yet`, h('p', {}, `${full ? '' : `Lineup couldn't store ${it}. `}Save ${it} to your phone now so you don't lose ${it}.${full ? ' Then delete some photos in Lineup to make room.' : ''}`), btn);
    await s.closed;
    if (unsaved.length) toast(many ? 'Your photos aren\'t saved yet' : 'Your photo isn\'t saved yet', { action: 'Save', onAction: offerUnsaved, ms: 60000 });
  }
  let thumbUrl = null;
  function thumbSrc(rec) { if (thumbUrl) URL.revokeObjectURL(thumbUrl); return thumbUrl = URL.createObjectURL(rec.thumb); }
  function showThumb(rec) { ui.thumb.hidden = false; ui.thumb.href = `#/photo/${rec.id}?fresh=1`; ui.thumb.setAttribute('aria-label', `See your last photo, ${rec.w} by ${rec.h} pixels`); ui.thumb.replaceChildren(h('img', { src: thumbSrc(rec), alt: '' })); }
  function thanks(recs) {
    window.speechSynthesis?.cancel(); stopLoop();
    const rec = recs.at(-1), panel = h('div', { class: 'cam-thanks', role: 'dialog', 'aria-label': 'Photo taken' }, h('img', { src: thumbSrc(rec), alt: 'The photo that was just taken' }),
      h('h1', {}, 'Thank you'), h('p', { class: 'cam-big' }, recs.length > 1 ? `${recs.length} photos taken. Hand it back.` : 'Photo taken. Hand it back.'),
      h('div', { class: 'stack tight' }, h('button', { type: 'button', class: 'btn primary wide', onclick: () => go(recs.length > 1 ? '#/photos' : `#/photo/${rec.id}?fresh=1`) }, 'I have my phone back'),
        h('button', { type: 'button', class: 'btn wide', onclick: () => { panel.remove(); ui.shutter.focus({ preventScroll: true }); coach.reset(); resume(); } }, icon('camera'), 'Take another')));
    app.append(panel); panel.querySelector('button').focus({ preventScroll: true });
  }

  // ---------- Life cycle ----------
  on(document, 'visibilitychange', () => {
    if (S.gone || !ui) return;
    if (document.hidden) { S.stopTimer?.(); stopLoop(); if (!opening) session.close(); window.speechSynthesis?.cancel(); }
    else { session.keepOpen(); keepAwake(); resume(); }
  });
  on(window, 'pageshow', e => { if (e.persisted) resume(); });
  on(window, 'keydown', e => { if (e.key === ' ' && ui && !e.target.closest('button,a,input,dialog')) { e.preventDefault(); press(); } });

  if (handoff) handoffSetup();
  else if (isDesktop()) desktopFirst();
  else if (settings().coachBefore) briefing();
  else start(false);

  return () => {
    S.gone = true; S.stopTimer?.(); stopLoop(); session.close(); motion?.stop(); tracker.stop(); wake?.release?.().catch?.(() => {});
    window.speechSynthesis?.cancel(); if (thumbUrl) URL.revokeObjectURL(thumbUrl); bin.forEach(f => f()); document.body.classList.remove('cam-on'); ui = null;
  };
}
