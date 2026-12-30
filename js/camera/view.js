// The camera: framing guides, live coaching and full-quality capture. Route #/camera/:styleId?mode=handoff&overlay=spiral&flip=1
import { h, icon, iconBtn, toast, sheet, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { STYLES, styleById, photoFor } from '../data/styles.js';
import { refs } from '../data/refs.js';
import { OVERLAYS, overlaySVG } from '../overlays.js';
import { addPhoto, setEdited, isQuotaError } from '../store.js';
import { asFile, saveFiles } from '../images.js';
import { loadVision, detect, measure } from '../vision.js';
import { createCoach, flashAdvice, isLevel } from './coach.js';
import { signFor, autoLight, zoomStops } from './signs.js';
import { createSigns, legend } from './signs-view.js';
import { createTracker } from './track.js';
import { createSession } from './session.js';
import { askMotion, motionNeedsTap, watchMotion } from './motion.js';
import { importButton, cameraAppButton, problemScreen } from './problems.js';
import { momentById, runOf, keepRun, nextShot, shotURL } from '../data/moments.js';
import { NEW_EDIT } from '../photos/looks.js';

const FLASH = { off: ['zap-off', 'Off'], auto: ['zap', 'Auto'], on: ['zap', 'On'] };
const wait = ms => new Promise(r => setTimeout(r, ms));

export async function render(root, { id, query }) {
  const style = styleById(id) || STYLES[0], handoff = query.get('mode') === 'handoff';
  // One shot from an occasion: the choices are made, and the next shot follows.
  const moment = handoff ? null : momentById(query.get('moment')), step = moment ? Math.min(moment.shots.length - 1, Math.max(0, Number(query.get('step')) || 0)) : 0;
  document.body.classList.add('immersive', 'cam-on');
  const S = {
    gone: false, overlay: OVERLAYS[query.get('overlay')] ? query.get('overlay') : style.overlays[0], flip: Number(query.get('flip')) & 3,
    guides: handoff || settings().guides, flash: 'off', timer: settings().timer || (style.coach.steady ? 3 : 0),
    tray: 'zoom', ghost: false, ghostAlpha: .4, tap: null, burst: false, shooting: false, vision: null, stopTimer: null, target: null, light: null, lastPhoto: null, opened: false, more: false,
    ev: style.ev || 0, evAuto: !style.ev, lens: null, evHard: false, evTold: false, focusHard: false, sharp: null, softSince: 0,   // brightness in stops, and whether the camera does it itself
  };
  // The example shown is the one that was framed with the chosen guide.
  const refSrc = () => new URL(`../../assets/ref/${photoFor(style, S.overlay)}.jpg`, import.meta.url).href;
  const bin = [], on = (t, e, f, o) => { t.addEventListener(e, f, o); bin.push(() => t.removeEventListener(e, f, o)); };
  const app = h('div', { class: 'cam' + (handoff ? ' cam-handoff' : '') });
  root.append(app);
  let refList = null; refs().then(r => { refList = r; newRef(); });
  const newRef = () => { for (const i of app.querySelectorAll('img[data-ref]')) { i.alt = refAlt(); if (i.src !== refSrc()) i.src = refSrc(); } };
  const refAlt = () => refList?.[photoFor(style, S.overlay)]?.alt || `Example of a ${style.name.toLowerCase()} photo`;
  /** The reference photo, or nothing if the file isn't there. */
  const refImg = (cls, gone) => { const i = h('img', { class: cls, alt: refAlt(), src: refSrc(), 'data-ref': '' }); i.addEventListener('error', () => { gone?.(); i.remove(); }); return i; };
  const guideOrder = [...style.overlays, ...Object.keys(OVERLAYS).filter(k => !style.overlays.includes(k))];
  const leave = () => go(moment ? '#/moment/' + moment.id : `#/shot/${style.id}`);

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
      helping() ? legend() : null,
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
    const chips = guideOrder.map(k => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === S.overlay), onclick: e => { S.overlay = k; S.flip = 0; for (const c of chips) c.setAttribute('aria-pressed', String(c === e.currentTarget)); draw(); newRef(); } }, OVERLAYS[k].short));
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
    ui.say.textContent = 'Opening the camera'; ui.say.classList.remove('cam-unseen'); ui.signs.draw(null); ui.shutter.disabled = true; opening = true;
    try {
      const ok = await session.open(session.facing, zoom);
      if (S.gone || document.hidden) return session.close();
      if (!ok) return;
    } catch (e) { console.warn(e); if (!S.gone) { stopLoop(); session.close(); ui = null; app.replaceChildren(problemScreen(e, style.id, () => start(true))); } return; }
    finally { opening = false; }
    S.opened = true; ui.shutter.disabled = false; shown = ''; ui.say.textContent = helping() && written() ? style.steps[0] : ''; setLight(S.ev, true);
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
    const guide = h('div', { class: 'cam-guide' }), ghost = h('div', { class: 'cam-ghost', hidden: true }), level = h('div', { class: 'cam-level' + (style.coach.target === 'none' ? ' cam-keep' : ''), hidden: true, 'aria-hidden': 'true' }, h('i', { class: 'cam-level-fix' }), h('i', { class: 'cam-level-line' }), h('span', {}));
    const sunMark = h('i', { class: 'cam-sun' }, icon('sun')), focusWord = h('span', { class: 'cam-focus-word' }), dot = h('div', { class: 'cam-dot', hidden: true, 'aria-hidden': 'true' }, h('i', { class: 'cam-box' }), h('i', { class: 'cam-track' }, sunMark), focusWord), count = h('div', { class: 'cam-count', hidden: true, role: 'timer' }), blink = h('i', { class: 'cam-blink' }), signs = createSigns();
    const finder = h('div', { class: 'cam-finder' }, video, ghost, guide, level, signs.el, dot, count, blink);
    const say = h('p', { class: 'cam-say', role: 'status', 'aria-live': 'polite' });
    const shutter = h('button', { type: 'button', class: 'cam-shutter', 'aria-label': 'Take photo', onclick: press }, h('i'));
    const tray = h('div', { class: 'cam-tray' }), thumb = h('a', { class: 'cam-thumb', hidden: true });
    const levelAsk = h('button', { type: 'button', class: 'chip cam-ask', hidden: true, onclick: async () => { levelAsk.hidden = true; needsAsk = false; if (await askMotion()) startMotion(); else toast('The level stays off. You can allow motion next time you open the camera.'); drawTools(); } }, icon('ruler'), 'Turn on level');
    ui = { signs, guide, ghost, level, dot, sunMark, focusWord, count, blink, finder, say, shutter, tray, thumb, levelAsk, tools: h('div', { class: 'cam-tools' }), side: h('div', { class: 'cam-side' }) };
    ui.stage = h('div', { class: 'cam-stage' }, finder);
    if (handoff) {
      ui.burst = h('button', { type: 'button', class: 'cam-burst', 'aria-pressed': 'false', onclick: e => { S.burst = !S.burst; e.currentTarget.setAttribute('aria-pressed', String(S.burst)); } }, 'Take 3');
      ui.tools.append(iconBtn('x', 'Stop and close the camera', leave));
      const small = h('div', { class: 'cam-likethis' }, refImg('', () => { small.classList.add('cam-none'); }), h('span', {}, 'Like this'));
      ui.side.append(h('div', { class: 'cam-controls' }, small, shutter, ui.burst)); tray.append(levelAsk); tray.classList.add('cam-tray-off');
    } else {
      ui.guideBtn = iconBtn('grid-3x3', 'Guides', () => openTray('guide'), { 'aria-expanded': 'false' });
      ui.refBtn = iconBtn('images', 'Example photo', () => openTray('ref'), { 'aria-expanded': 'false' });
      ui.flipBtn = iconBtn('switch-camera', 'Switch between back and front camera', switchCamera);
      ui.flashBtn = h('button', { type: 'button', class: 'cam-tool', hidden: true, onclick: nextFlash });
      ui.timerBtn = h('button', { type: 'button', class: 'cam-tool', onclick: () => { S.timer = { 0: 3, 3: 10 }[S.timer] || 0; setSetting('timer', S.timer); drawTools(); } });
      ui.levelBtn = h('button', { type: 'button', class: 'cam-tool', onclick: async () => { if (needsAsk) return levelAsk.click(); const v = !settings().level; setSetting('level', v); drawTools(); if (v && await askMotion()) { startMotion(); ui.levelAsk.hidden = true; await wait(1200); if (!S.gone && !motion.working) toast('This device has no motion sensor, so the level can\'t show.'); } if (!v) level.hidden = true; } });
      ui.voiceBtn = h('button', { type: 'button', class: 'cam-tool', onclick: () => { const v = !settings().voice; setSetting('voice', v); if (v) { unlockVoice(); speak('Voice help is on'); } else window.speechSynthesis?.cancel(); drawTools(); } });
      ui.lightBtn = h('button', { type: 'button', class: 'cam-tool', 'aria-expanded': 'false', onclick: () => openTray('light') });
      ui.moreBtn = h('button', { type: 'button', class: 'cam-tool cam-more', 'aria-expanded': 'false', 'aria-label': 'More camera controls', onclick: () => { S.more = !S.more; if (!S.more && S.tray !== 'zoom') { S.tray = 'zoom'; drawTray(); } drawTools(); } });
      ui.title = h('p', { class: 'cam-title' }, h('strong', {}, moment ? moment.shots[step].name : style.name), moment ? h('span', {}, `${step + 1} of ${moment.shots.length}`) : null);
      ui.tools.append(iconBtn('x', 'Close the camera', leave), ui.title, ui.lightBtn, ui.flashBtn, ui.timerBtn, ui.levelBtn, ui.voiceBtn, ui.moreBtn);
      // The example is always in view, so nobody has to look for it.
      const like = h('button', { type: 'button', class: 'cam-like', 'aria-label': 'Example photo. Tap to lay it over the picture.', onclick: () => openTray('ref') }, refImg('', () => like.remove()));
      ui.side.append(h('div', { class: 'cam-controls' }, h('div', { class: 'cam-slot' }, like, thumb), ui.guideBtn, shutter, ui.refBtn, ui.flipBtn));
      const probe = new Image(); probe.onerror = () => { ui?.refBtn && (ui.refBtn.style.visibility = 'hidden'); }; probe.src = refSrc();
      drawTools();
    }
    app.replaceChildren(ui.tools, ui.stage, say, tray, ui.side);
    gestures(finder); drawGuide(); drawTray();
  }
  function tool(btn, ic, word, label, active) { btn.replaceChildren(icon(ic), h('span', {}, word)); btn.setAttribute('aria-label', label); btn.classList.toggle('cam-active', active); }
  function drawTools() {
    if (!ui?.flashBtn) return;
    // Out of the way until asked for. Anything switched on stays visible, so it never surprises anyone.
    const show = (btn, on, able = true) => { btn.hidden = !able || !(S.more || on); };
    show(ui.flashBtn, S.flash !== 'off', session.canFlash() && session.facing !== 'user'); show(ui.lightBtn, !S.evAuto || S.tray === 'light'); show(ui.timerBtn, !!S.timer); show(ui.voiceBtn, settings().voice); show(ui.levelBtn, needsAsk);
    app.classList.toggle('cam-all', S.more); ui.moreBtn.setAttribute('aria-expanded', String(S.more)); tool(ui.moreBtn, S.more ? 'x' : 'sliders-horizontal', S.more ? 'Less' : 'More', S.more ? 'Fewer camera controls' : 'More camera controls', false);
    tool(ui.flashBtn, FLASH[S.flash][0], FLASH[S.flash][1], `Flash: ${FLASH[S.flash][1].toLowerCase()}`, S.flash !== 'off');
    const lit = S.evAuto ? 'Auto' : S.ev ? evText(S.ev) : 'Normal'; tool(ui.lightBtn, 'sun', lit, `Brightness: ${S.evAuto ? 'automatic' : S.ev ? evText(S.ev) : 'normal'}`, !S.evAuto);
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
    dropTap(); coach.reset(); S.light = S.target = null; S.ev = 0; S.evAuto = true;
    try { await session.open(next, next === 'user' ? 1 : style.zoom); if (S.gone || document.hidden) session.close(); else setLight(0, true); }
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
    if (!ui || handoff) return; drawTools();
    ui.guideBtn.setAttribute('aria-expanded', String(S.tray === 'guide')); ui.refBtn.setAttribute('aria-expanded', String(S.tray === 'ref')); ui.lightBtn.setAttribute('aria-expanded', String(S.tray === 'light')); ui.tray.classList.toggle('cam-wide', S.tray !== 'zoom');
    ui.guideBtn.classList.toggle('cam-active', S.guides); ui.refBtn.classList.toggle('cam-active', S.ghost);
    if (S.tray === 'guide') {
      const chip = (label, active, fn) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(active), onclick: () => { const x = ui.tray.querySelector('.chips').scrollLeft; fn(); setSetting('guides', S.guides); drawGuide(); drawTray(); ui.tray.querySelector('.chips').scrollLeft = x; } }, label);
      const flips = OVERLAYS[S.overlay].flips;
      ui.tray.replaceChildren(S.guides && flips ? iconBtn('flip-horizontal', 'Flip the guide', () => { S.flip = (S.flip + 1) % flips; drawGuide(); }) : '', h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide' },
        chip('Off', !S.guides, () => { S.guides = false; }), guideOrder.map(k => chip(OVERLAYS[k].short, S.guides && k === S.overlay, () => { if (k !== S.overlay) S.flip = 0; S.overlay = k; S.guides = true; newRef(); }))));
    } else if (S.tray === 'light') {
      const slide = ui.lightSlide = h('input', { type: 'range', min: '-2', max: '2', step: '.1', value: String(S.ev), 'aria-label': 'Brightness', oninput: e => { const v = +e.target.value; byHand(Math.abs(v) < .15 ? 0 : v); } });
      ui.tray.replaceChildren(iconBtn('minus', 'Darker', () => byHand(S.ev - .3)), slide, iconBtn('plus', 'Brighter', () => byHand(S.ev + .3)), h('button', { type: 'button', class: 'cam-reset', 'aria-pressed': String(S.evAuto), onclick: () => { S.evAuto = true; setLight(0, true); drawTray(); } }, 'Auto'));
    } else if (S.tray === 'ref') {
      const slide = h('input', { type: 'range', min: '10', max: '80', value: String(S.ghostAlpha * 100), 'aria-label': 'How strongly the example shows', disabled: !S.ghost, oninput: e => { S.ghostAlpha = e.target.value / 100; ui.ghost.style.opacity = S.ghostAlpha; } });
      ui.tray.replaceChildren(h('button', { type: 'button', class: 'cam-ref', 'aria-pressed': String(S.ghost), 'aria-label': 'Lay the example over the view', onclick: () => { S.ghost = !S.ghost; if (S.ghost && !ui.ghost.firstChild) ui.ghost.append(refImg('')); ui.ghost.hidden = !S.ghost; ui.ghost.style.opacity = S.ghostAlpha; drawTray(); } }, refImg(''), h('span', {}, S.ghost ? 'Hide' : 'Lay over')), slide);
    } else {
      const z = session.zoomRange, now = session.zoom || 1, stops = zoomStops(z);
      const best = stops.reduce((a, v) => Math.abs(Math.log(v / now)) < Math.abs(Math.log(a / now)) ? v : a, stops[0]);
      ui.tray.replaceChildren(stops.length > 1 ? '' : ui.levelAsk, stops.length > 1 ? h('div', { class: 'cam-zoom', role: 'group', 'aria-label': 'Zoom' }, stops.map(v => h('button', { type: 'button', 'aria-pressed': String(v === best), class: v === S.lens ? 'cam-tap' : null, 'aria-label': `Zoom ${v} times`, onclick: () => zoomTo(v) }, (v === best ? Math.round(now * 10) / 10 : v) + 'x'))) : '');
    }
  }
  function zoomTo(v) { session.setZoom(v).catch(() => {}).then(() => { if (S.tray === 'zoom') drawTray(); }); if (S.tray === 'zoom') drawTray(); dropTap(); }
  function drawGuide() {
    if (!ui) return;
    const [w, h1] = session.size;
    ui.guide.replaceChildren(S.guides ? overlaySVG(S.overlay, { ratio: w && h1 ? w / h1 : .75, flip: S.flip }) : '');
  }
  // ---------- Brightness ----------
  const evText = v => `${v > 0 ? '+' : '\u2212'}${Math.abs(v).toFixed(1)}`;
  let evNext = null;
  function byHand(v) { if (S.evAuto) { S.evAuto = false; ui.tray.querySelector('.cam-reset')?.setAttribute('aria-pressed', 'false'); } return setLight(v); }
  /** In stops: +1 is twice as much light. Where the camera can't be told, the picture on screen shows the result and the photo gets it after the shot. */
  async function setLight(v, quiet = false) {
    S.ev = Math.round(Math.min(2, Math.max(-2, v)) * 10) / 10; if (Math.abs(S.ev) < .05) S.ev = 0;
    if (!S.evHard) video.style.filter = S.ev && !session.ownBrightness ? `brightness(${2 ** (S.ev / 2.2)})` : '';
    if (ui) { drawTools(); ui.sunMark.style.top = `${50 - S.ev * 25}%`; ui.dot.classList.toggle('cam-lit', !!S.ev); if (S.tray === 'light' && ui.lightSlide && document.activeElement !== ui.lightSlide) ui.lightSlide.value = S.ev; else if (ui.lightSlide && Math.abs(ui.lightSlide.value - S.ev) > .15) ui.lightSlide.value = S.ev; ui.lightSlide?.setAttribute('aria-valuetext', S.ev ? `${evText(S.ev)} stops` : 'Normal'); }
    if (!quiet && S.ev && !S.evTold && !session.ownBrightness) { S.evTold = true; note('Your photo is saved this way. The original is kept too.'); }
    const busy = evNext !== null; evNext = S.ev; if (busy) return;   // a fast drag only sends the newest value
    while (evNext !== null) { const want = evNext; S.evHard = await session.setBrightness(want); if (evNext === want) evNext = null; }
    video.style.filter = S.ev && !S.evHard ? `brightness(${2 ** (S.ev / 2.2)})` : '';
  }

  function gestures(el) {
    let ev0 = null;
    const pts = new Map(); let from = null, moved = false, z0 = 1, many = false;
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } if (pts.size === 1) { moved = many = false; ev0 = S.ev; } if (pts.size === 2) { many = true; from = gap(); z0 = session.zoom || 1; } });
    el.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) moved = true; if (moved && pts.size === 1 && !many && S.tap && !handoff && !S.shooting) byHand(ev0 - (e.clientY - p.y) / (el.clientHeight * .2)); if (pts.size === 2) { p.x = e.clientX; p.y = e.clientY; if (session.zoomRange && !handoff) zoomTo(z0 * gap() / from); } });
    const up = e => { if (pts.delete(e.pointerId) && !pts.size && !moved && !many && e.type === 'pointerup') pick(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  function pick(e) {
    if (!S.opened) return;
    const r = ui.finder.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (video.classList.contains('cam-mirror')) x = 1 - x;
    const first = !S.tap; S.tap = { x, y }; S.sharp = null; S.softSince = 0; tracker.start(video, x, y); drawDot(); ui.dot.classList.remove('cam-hit'); void ui.dot.offsetWidth; ui.dot.classList.add('cam-hit');
    session.focusAt(x, y).then(ok => { S.focusHard = ok; });
    if (first && !handoff && !S.dragTold) { S.dragTold = true; note('Slide up for brighter, down for darker.'); }
  }
  function dropTap() { S.tap = null; tracker.stop(); drawDot(); }
  function drawDot() { if (!ui) return; ui.dot.hidden = !S.tap; if (S.tap) { const sx = video.classList.contains('cam-mirror') ? 1 - S.tap.x : S.tap.x; ui.dot.classList.toggle('cam-left', sx > .76); ui.focusWord.textContent = S.sharp === null ? '' : S.sharp ? 'Sharp' : 'Not sharp yet'; ui.dot.classList.toggle('cam-soft', S.sharp === false); ui.dot.style.left = (video.classList.contains('cam-mirror') ? 1 - S.tap.x : S.tap.x) * 100 + '%'; ui.dot.style.top = S.tap.y * 100 + '%'; } }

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
  /** Sentences are optional, except for someone who was just handed the phone. */
  const written = () => handoff || settings().coachWords;
  const wantsObjects = ['person', 'pet', 'object'].includes(style.coach.target);
  function startLoop() {
    stopLoop(); looping = true; const mine = loop; let looks = 0, gap = 140, tip = 0, tipAt = -Infinity, seen = true;
    if (S.vision === null && helping() && style.coach.target !== 'none') { S.vision = 'loading'; loadVision({ objects: wantsObjects }).then(() => { S.vision = 'on'; }, e => { console.warn('Live detection is off', e); S.vision = 'failed'; }); }
    const tick = async () => {
      if (mine !== loop || S.gone) return;
      const t0 = performance.now();
      if (!document.hidden && !S.shooting && session.live && video.readyState >= 2) {
        try {
          const live = helping(), found = live && S.vision === 'on' ? await detect(video, { objects: wantsObjects, fine: style.coach.target === 'people' || (!seen && ['face', 'person'].includes(style.coach.target)) }) : { faces: [], objects: [] };
          if (mine !== loop || !ui) return;
          seen = found.faces.length > 0;   // nobody found: the next look searches harder, for a small face far away
          if (S.tap) { const p = tracker.step(video); if (p) S.tap = p; else S.tap = null; if (S.tap && ++looks % 3 === 0) checkFocus(); drawDot(); }
          const face = [...found.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0], chosen = coach.target?.face;
          S.light = measure(video, chosen && found.faces.length ? found.faces.reduce((a, f) => Math.hypot(f.x - chosen.x, f.y - chosen.y) < Math.hypot(a.x - chosen.x, a.y - chosen.y) ? f : a) : face);
          if (S.ev && !S.evHard) for (const k of ['brightness', 'subject']) if (S.light[k] !== null) S.light[k] = Math.min(1, S.light[k] * 2 ** (S.ev / 2.2));   // the coach judges what the photo will be
          let settling = false;
          if (S.evAuto) { const v = autoLight(S.ev, S.light, style, session.ownBrightness); settling = v !== S.ev; if (settling) setLight(v, true); }
          const see = { ...found, light: settling ? null : S.light, tilt: motion?.tilt || null, shake: motion?.shake ?? null, selfie: session.selfie, tap: S.tap, vision: S.vision === 'on' };
          if (live) {
            const m = coach.update(see, performance.now()); S.target = coach.target;
            if (m?.kind === 'tip' && !handoffDone()) { if (performance.now() - tipAt > 7000) { show({ text: S.vision === 'loading' ? style.steps[0] : style.steps[tip++ % style.steps.length], ok: false, id: 'tip' }); tipAt = performance.now(); } }
            else if (m) { show(m); tipAt = -Infinity; }
            drawSign(m, see);
          } else { show({ text: '', ok: false, id: 'none' }); drawSign(null); }
        } catch (e) { console.warn(e); if (++S.errors > 5) S.vision = 'failed'; }
      }
      const took = performance.now() - t0; gap = Math.min(700, gap * .7 + Math.max(140, took * 2.2) * .3);   // slow phone: look less often
      setTimeout(tick, Math.max(30, gap - took));
    };
    S.errors = 0; tick();
  }
  let arrowsTold = false;
  function drawSign(m, see) {
    if (handoffDone()) return;
    const range = handoff ? null : session.zoomRange;
    let sign = m && signFor(m, { target: S.target, tilt: see.tilt, selfie: see.selfie, zoom: session.zoom, stops: zoomStops(range), base: style.zoom, stuck: performance.now() - coach.since }, style);
    if (!sign && S.vision === 'loading' && m?.kind === 'tip') sign = { type: 'badge', icon: 'focus', word: 'Getting the arrows ready' };
    if (S.vision === 'failed' && m?.kind === 'tip' && !written() && !arrowsTold) { arrowsTold = true; note('Arrows can\'t run on this phone. Use the yellow lines.'); }
    ui.signs.draw(sign, { mirrored: video.classList.contains('cam-mirror'), words: !written() || !!sign?.lens });
    ui.finder.classList.toggle('cam-signing', !!sign && !['ok', 'turn'].includes(sign.type));
    const lens = sign?.lens ?? null; if (lens !== S.lens) { S.lens = lens; if (S.tray === 'zoom') drawTray(); }
  }
  /** Is the tapped spot sharp? The phone focuses by itself, so this says when it has. */
  function checkFocus() {
    const v = measure(video, { x: S.tap.x - .07, y: S.tap.y - .05, w: .14, h: .1 }).sharpness; S.sharp = v > .12 ? true : v < .08 ? false : null;   // measured: sharp photos score .15 and up, blurred ones .09 and down
    if (S.sharp !== false) { S.softSince = 0; return; } const t = performance.now(); S.softSince ||= t;
    if (t - S.softSince > 3000 && S.softSince > 0) { S.softSince = Infinity; note('Not sharp here yet. Hold still, or step back a little.'); }
  }
  const stopLoop = () => { loop++; looping = false; };
  const handoffDone = () => !!app.querySelector('.cam-thanks');
  let shown = '', noteUntil = 0;
  /** A short explanation in the instruction line, so nothing covers the picture. */
  function note(text) { noteUntil = performance.now() + 3800; shown = text; ui.say.classList.remove('cam-good', 'cam-unseen'); ui.say.replaceChildren(h('span', {}, text)); }
  function show(m) {
    if (performance.now() < noteUntil) return;
    if (isDesktop()) m = { ...m, text: m.text.replace('the phone', 'the camera') };
    ui.say.classList.toggle('cam-unseen', !written()); ui.say.classList.toggle('cam-good', !!m.ok); ui.shutter.classList.toggle('cam-ready', !!m.ok);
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
    if (moment) return review(rec);
    if (settings().coachAfter) return go(`#/photo/${rec.id}?fresh=1`);
    showThumb(rec);
  }
  function blink() { ui.blink.classList.remove('cam-go'); void ui.blink.offsetWidth; ui.blink.classList.add('cam-go'); try { navigator.vibrate?.(12); } catch { /* optional */ } }
  const unsaved = [];
  /** Store the untouched file. If the phone refuses, the photo is offered for saving, never dropped. */
  async function keep(shot) {
    try {
      const rec = await addPhoto(shot.blob, { source: 'camera', styleId: style.id, capture: { method: shot.method, stream: shot.stream, flash: shot.flash } });
      if (S.ev && !S.evHard && !(S.evAuto && Math.abs(S.ev) < .25)) await applyLight(rec, S.ev);
      const shape = (a, b) => Math.max(a, b) / Math.min(a, b);
      if (shot.method === 'photo' && !S.gone && Math.abs(shape(rec.w, rec.h) - shape(...shot.stream)) > .04) toast('The photo shows a little more around the edges than the screen did.', { ms: 5000 });
      if (shot.method === 'frame' && !S.gone && !moment) toast(`Saved from the live view at ${rec.w} x ${rec.h}. Your camera app gives more detail.`, { ms: 5000 });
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
  /** Safari can't set the camera's brightness, so the photo gets it now, from the full-size file. The original stays. */
  async function applyLight(rec, ev) {
    try {
      const { renderEdit } = await import('../photos/develop-render.js'), light = { ...NEW_EDIT, delta: { exposure: Math.round(ev * 50) } }, out = await renderEdit(rec.blob, { light });
      if (out) { const next = await setEdited(rec.id, out.blob, { light, wasSaved: null }); if (next) rec.thumb = next.edited.thumb; }
    } catch (e) { console.warn(e); toast('The photo is saved, but without the brightness change. Use Light and color to set it.', { ms: 6000 }); }
  }
  let thumbUrl = null;
  function thumbSrc(rec) { if (thumbUrl) URL.revokeObjectURL(thumbUrl); return thumbUrl = URL.createObjectURL(rec.thumb); }
  function showThumb(rec) { ui.side.querySelector('.cam-like')?.remove(); ui.thumb.hidden = false; ui.thumb.href = `#/photo/${rec.id}?fresh=1`; ui.thumb.setAttribute('aria-label', `See your last photo, ${rec.w} by ${rec.h} pixels`); ui.thumb.replaceChildren(h('img', { src: thumbSrc(rec), alt: '' })); }
  /** After a shot from an occasion: keep it and go on, or take it again. Feedback and editing stay in Photos. */
  function review(rec) {
    stopLoop(); window.speechSynthesis?.cancel();
    const run = runOf(moment.id); run.photos[step] = rec.id; run.draft = null; keepRun(run);
    const next = nextShot(moment, run, step + 1), n = Object.keys(run.photos).length, big = URL.createObjectURL(rec.edited?.blob || rec.blob); bin.push(() => URL.revokeObjectURL(big));
    const panel = h('div', { class: 'cam-thanks cam-review', role: 'dialog', 'aria-label': 'Your photo' }, h('img', { src: big, alt: 'The photo you just took' }),
      n === 1 && rec.capture?.method === 'frame' ? h('p', { class: 'small' }, `Taken at ${rec.w} x ${rec.h}. Your camera app gives more detail.`) : null,
      h('div', { class: 'stack tight' },
        h('button', { type: 'button', class: 'btn primary wide', onclick: () => go(next < 0 ? `#/moment/${moment.id}/done` : shotURL(moment, next)) }, next < 0 ? [icon('sparkles'), 'Make my post'] : ['Next: ' + moment.shots[next].name.toLowerCase(), icon('chevron-right')]),
        h('div', { class: 'cam-two' }, h('button', { type: 'button', class: 'btn', onclick: () => { panel.remove(); ui.shutter.focus({ preventScroll: true }); coach.reset(); resume(); } }, icon('rotate-ccw'), 'Again'),
          next < 0 ? null : h('a', { class: 'btn', href: `#/moment/${moment.id}/done` }, icon('check'), n > 1 ? 'Finish here' : 'Just this one'))));
    app.append(panel); panel.querySelector('button').focus({ preventScroll: true });
  }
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
  else if (settings().coachBefore && !moment) briefing();
  else start(false);

  return () => {
    S.gone = true; S.stopTimer?.(); stopLoop(); session.close(); motion?.stop(); tracker.stop(); wake?.release?.().catch?.(() => {});
    window.speechSynthesis?.cancel(); if (thumbUrl) URL.revokeObjectURL(thumbUrl); bin.forEach(f => f()); document.body.classList.remove('cam-on'); ui = null;
  };
}
