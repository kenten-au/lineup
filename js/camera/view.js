// The camera: framing guides, live coaching and full-quality capture. Route #/camera, or #/camera/:styleId?mode=handoff&overlay=spiral&flip=1
import { h, icon, iconBtn, toast, sheet, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { ANY, STYLES, styleById, photoFor } from '../data/styles.js';
import { refs } from '../data/refs.js';
import { OVERLAYS, guidesFor, overlaySVG } from '../overlays.js';
import { addPhoto, setEdited, isQuotaError } from '../store.js';
import { asFile, saveFiles, shareFiles, sharing, makeCanvas, scaled } from '../images.js';
import { fileFor, markSaved } from '../photos/shared.js';
import { loadVision, detect, measure, gist, loadScenes } from '../vision.js';
import { createCoach, flashAdvice, isLevel } from './coach.js';
import { signFor, autoLight, zoomStops, HOLD_STILL } from './signs.js';
import { createSigns } from './signs-view.js';
import { createAuto, createStillness } from './auto.js';
import { kindSheet, howSheet, menuSheet, kindName, pic } from './menus.js';
import { createGuess, sceneOf } from './guess.js';
import { recentKind, rememberShot } from '../guide/common.js';
import { createAutoZoom } from './zoom.js';
import { createTracker } from './track.js';
import { createSession } from './session.js';
import { askMotion, motionNeedsTap, motionOpen, watchMotion } from './motion.js';
import { importButton, cameraAppButton, problemScreen } from './problems.js';
import { momentById, runOf, keepRun, nextShot, shotURL } from '../data/moments.js';
import { NEW_EDIT } from '../photos/looks.js';
import { turnedUpright } from '../photos/exif.js';

const FLASH = { off: ['zap-off', 'Off'], auto: ['zap', 'Auto'], on: ['zap', 'On'] };
const wait = ms => new Promise(r => setTimeout(r, ms));
let sizeTold = false, kindFound = false;   // once per visit is enough

export async function render(root, { id, query }) {
  // own: what the person chose. style: what the camera goes by, which Auto detect changes to what it sees.
  const own = styleById(id) || styleById(recentKind()) || ANY, handoff = query.get('mode') === 'handoff';
  // One shot from an occasion: the choices are made, and the next shot follows.
  let style = own; const saveAs = () => style.any ? null : style.id;
  const moment = handoff ? null : momentById(query.get('moment')), step = moment ? Math.min(moment.shots.length - 1, Math.max(0, Number(query.get('step')) || 0)) : 0;
  document.body.classList.add('immersive', 'cam-on');
  /** Another kind of photo replaces this one, so Back never walks through every kind that was tried. */
  const swap = to => location.replace('#/camera/' + to);
  const S = {
    gone: false, overlay: OVERLAYS[query.get('overlay')] ? query.get('overlay') : style.overlays[0], flip: Number(query.get('flip')) & 3,
    guides: handoff || settings().guides, flash: 'off', timer: settings().timer || (style.coach.steady ? 3 : 0),
    tray: 'zoom', ghost: false, ghostAlpha: .4, tap: null, burst: false, shooting: false, vision: null, stopTimer: null, target: null, light: null, lastPhoto: null, opened: false, more: false, auto: !handoff && settings().auto,
    ev: style.ev || 0, evAuto: !style.ev, lens: null, zoomAuto: true, zoomedAt: -Infinity, turnedAt: 0, evHard: false, evTold: false, focusHard: false, sharp: null, softSince: 0,   // brightness in stops, and whether the camera does it itself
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
  const guideOrder = () => guidesFor(style.overlays);
  const leave = () => go(moment ? '#/moment/' + moment.id : handoff ? '#/camera/' + style.id : '#/photos');

  // ---------- Live parts ----------
  const video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Live camera view' });
  const session = createSession(video, { onChange: syncCamera, onEnded: () => { if (!document.hidden && !S.gone) reopen(); } });
  const coach = createCoach(style), tracker = createTracker(), auto = createAuto(), zoomer = createAutoZoom(), stillness = createStillness(makeCanvas), guess = createGuess();
  let facing = style.facing || null;   // selfies start with the front camera
  let opening = false, looping = false, needsAsk = false, motion = null, wake = null, loop = 0, ui = null, reopening = false;

  // ---------- Before the camera ----------
  function desktopFirst() {
    app.replaceChildren(h('div', { class: 'cam-panel' },
      h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close', leave)),
      h('h1', {}, 'Bring in photos from your phone'),
      h('p', {}, 'A computer is best for choosing and laying out photos. Take them on your phone, then import them here.'),
      h('div', { class: 'stack tight' }, importButton(saveAs(), { label: 'Import photos', cls: 'btn primary wide' }),
        h('button', { type: 'button', class: 'btn wide', onclick: () => start(true) }, icon('camera'), 'Use this computer\'s webcam'))));
  }
  function handoffSetup() {
    const print = h('div', { class: 'cam-setup-print' }), draw = () => { print.querySelector('svg')?.remove(); print.append(overlaySVG(S.overlay, { ratio: .75, flip: S.flip })); flip.hidden = !OVERLAYS[S.overlay].flips; };
    const flip = h('button', { type: 'button', class: 'chip', onclick: () => { S.flip = (S.flip + 1) % OVERLAYS[S.overlay].flips; draw(); } }, icon('flip-horizontal'), 'Flip');
    const chips = guideOrder().map(k => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === S.overlay), onclick: e => { S.overlay = k; S.flip = 0; for (const c of chips) c.setAttribute('aria-pressed', String(c === e.currentTarget)); draw(); newRef(); } }, OVERLAYS[k].short));
    const kinds = STYLES.filter(s => s.ofMe).map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s === style), onclick: () => swap(s.id + '?mode=handoff') }, s.name));
    print.append(refImg('', () => print.classList.add('cam-noref')));
    app.replaceChildren(h('div', { class: 'cam-panel' },
      h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close', leave)),
      h('h1', {}, 'Set up your photo'), h('p', {}, 'Pick how you want it framed. The person holding the phone will see one instruction at a time.'),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Kind of photo' }, kinds), print, h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide' }, flip, chips),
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
    needsAsk = !tapped && motionNeedsTap() && settings().level && hasLevel(); ui.levelAsk.hidden = !needsAsk; drawTools();
    await openCamera(own.zoom);
  }
  async function openCamera(zoom) {
    ui.say.textContent = settings().welcomed ? 'Opening the camera' : 'Lineup needs the camera to show you where to move. Photos stay on this phone.'; ui.say.classList.remove('cam-unseen'); ui.signs.draw(null); ui.shutter.disabled = true; opening = true;
    try {
      const ok = await session.open(facing || session.facing, zoom); facing = null;
      if (S.gone || document.hidden) return session.close();
      if (!ok) return;
    } catch (e) { console.warn(e); if (!S.gone) { stopLoop(); session.close(); ui = null; app.replaceChildren(problemScreen(e, saveAs(), () => start(true))); } return; }
    finally { opening = false; }
    if (!settings().welcomed) setSetting('welcomed', true);
    if (!S.opened && !moment && !kindFound && (own.any || !settings().kindTapped)) app.querySelector('.cam-kind')?.classList.add('cam-pulse');   // until someone has found it; and always while nothing is chosen
    S.opened = true; S.openedAt = performance.now(); auto.reset(); stillness.reset(); ui.shutter.disabled = false; shown = ''; ui.say.textContent = helping() && written() ? own.steps[0] : ''; setLight(S.ev, true);
    coach.reset(); keepAwake(); startLoop();
    if (!moment && !handoff && !settings().kindAsked) return firstChoice();
    if (S.auto && !own.any && !settings().autoTold) { setSetting('autoTold', true); note('Hold still. Lineup zooms and takes the photo.'); }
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
    const finder = h('div', { class: 'cam-finder' }, video, h('i', { class: 'cam-fill', 'aria-hidden': 'true' }), ghost, guide, level, signs.el, dot, count, blink);
    const say = h('p', { class: 'cam-say', role: 'status', 'aria-live': 'polite' });
    const shutter = h('button', { type: 'button', class: 'cam-shutter', 'aria-label': 'Take photo', onclick: press }, h('i'));
    const tray = h('div', { class: 'cam-tray' }), thumb = h('a', { class: 'cam-thumb', hidden: true });
    const levelAsk = h('button', { type: 'button', class: 'chip cam-ask', hidden: true, onclick: async () => { levelAsk.hidden = true; needsAsk = false; if (await askMotion()) startMotion(); else toast('The level stays off. To allow motion, close Lineup, open it again and tap Level.'); drawTools(); } }, icon('ruler'), 'Turn on level');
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
      ui.title = moment ? h('p', { class: 'cam-title' }, h('strong', {}, moment.shots[step].name), h('span', {}, `${step + 1} of ${moment.shots.length}`))
        : h('div', { class: 'cam-title' }, ui.kindBtn = h('button', { type: 'button', 'aria-haspopup': 'dialog', onclick: e => { e.currentTarget.classList.remove('cam-pulse'); kindFound = true; setSetting('kindTapped', true); kindSheet(own.id, k => { if (k !== own.id) swap(k); }); } }));
      drawKind();
      ui.autoBtn = h('button', { type: 'button', class: 'cam-auto-btn', onclick: () => { setAuto(!S.auto); } }, h('span', {}, 'Auto shoot'));
      ui.howBtn = h('button', { type: 'button', class: 'cam-tool', 'aria-haspopup': 'dialog', onclick: () => howSheet(style) }); tool(ui.howBtn, 'circle-help', 'How to', 'How to take this photo', false);
      ui.tools.append(moment ? iconBtn('x', 'Close the camera', leave) : iconBtn('menu', 'Menu', () => menuSheet(), { 'aria-haspopup': 'dialog' }), ui.title, ui.lightBtn, ui.flashBtn, ui.timerBtn, ui.levelBtn, ui.voiceBtn, ui.moreBtn);
      // The example is always in view, so nobody has to look for it.
      const like = own.any ? h('a', { class: 'cam-like cam-roll', href: '#/photos', 'aria-label': 'Your photos' }, icon('images')) : h('button', { type: 'button', class: 'cam-like', 'aria-label': 'Example photo. Tap to lay it over the picture.', onclick: () => openTray('ref') }, refImg('', () => like.remove()));
      ui.side.append(h('div', { class: 'cam-controls' }, h('div', { class: 'cam-slot' }, like, thumb), ui.autoBtn, ui.guideBtn, shutter, ui.howBtn, ui.refBtn, ui.flipBtn));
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
    show(ui.flashBtn, S.flash !== 'off', session.canFlash() && session.facing !== 'user'); show(ui.lightBtn, !S.evAuto || S.tray === 'light'); show(ui.timerBtn, !!S.timer); show(ui.voiceBtn, settings().voice); show(ui.levelBtn, false, hasLevel);
    // More swaps the two everyday buttons for the two that change what is drawn on the picture.
    ui.guideBtn.hidden = !S.more; ui.autoBtn.hidden = S.more; ui.refBtn.hidden = !S.more || !!own.any; ui.howBtn.hidden = S.more && !own.any;
    app.classList.toggle('cam-auto', S.auto); ui.autoBtn.setAttribute('aria-pressed', String(S.auto)); ui.autoBtn.setAttribute('aria-label', 'Auto shoot. Takes the photo when it is lined up');
    app.classList.toggle('cam-all', S.more); ui.moreBtn.setAttribute('aria-expanded', String(S.more)); tool(ui.moreBtn, S.more ? 'x' : 'sliders-horizontal', S.more ? 'Less' : 'More', S.more ? 'Fewer camera controls' : 'More camera controls', false);
    tool(ui.flashBtn, FLASH[S.flash][0], FLASH[S.flash][1], `Flash: ${FLASH[S.flash][1].toLowerCase()}`, S.flash !== 'off');
    const lit = S.evAuto ? 'Light' : S.ev ? evText(S.ev) : 'Normal'; tool(ui.lightBtn, 'sun', lit, `Brightness: ${S.evAuto ? 'automatic' : S.ev ? evText(S.ev) : 'normal'}`, !S.evAuto);
    tool(ui.timerBtn, 'timer', S.timer ? `${S.timer} s` : 'Off', S.timer ? `Timer: ${S.timer} seconds` : 'Timer: off', !!S.timer);
    if (needsAsk) tool(ui.levelBtn, 'ruler', 'Turn on', 'Turn on level', false);
    else tool(ui.levelBtn, 'ruler', settings().level ? 'Level' : 'Off', `Level: ${settings().level ? 'on' : 'off'}`, settings().level);
    tool(ui.voiceBtn, settings().voice ? 'volume-2' : 'volume-x', settings().voice ? 'Voice' : 'Off', `Spoken help: ${settings().voice ? 'on' : 'off'}`, settings().voice);
  }
  function advice() { return flashAdvice(style, { light: S.light, target: S.target, mode: S.flash, selfie: session.facing === 'user' }); }
  function nextFlash() { S.flash = { off: 'auto', auto: 'on', on: 'off' }[S.flash]; drawTools(); note(advice().text); }
  async function switchCamera() {
    if (session.busy || S.shooting || S.stopTimer || opening) return;
    const next = session.facing === 'user' ? 'environment' : 'user';
    // The front camera is for selfies, so the help changes with it.
    if (!moment && own.any && next === 'user') return swap('selfie'); if (!moment && style.facing === 'user' && next === 'environment') return swap('any');
    ui.flipBtn.disabled = ui.shutter.disabled = true; auto.reset(); stillness.reset();
    dropTap(); coach.reset(); S.light = S.target = null; S.ev = 0; S.evAuto = true; S.evSlid = false;
    try { await session.open(next, next === 'user' ? 1 : own.zoom); if (S.gone || document.hidden) session.close(); else setLight(0, true); }
    catch (e) { console.warn(e); await session.open(next === 'user' ? 'environment' : 'user', own.zoom).catch(() => {}); toast('That camera didn\'t open'); }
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
      ui.tray.replaceChildren(S.guides && flips ? iconBtn('flip-horizontal', 'Flip the guide', () => { S.flip = (S.flip + 1) % flips; S.turned = true; drawGuide(); }) : '', h('div', { class: 'chips', role: 'group', 'aria-label': 'Guide' },
        chip('Off', !S.guides, () => { S.guides = false; }), guideOrder().map(k => chip(OVERLAYS[k].short, S.guides && k === S.overlay, () => { if (k !== S.overlay) S.flip = 0; S.overlay = k; S.picked = S.guides = true; newRef(); }))));
    } else if (S.tray === 'light') {
      const slide = ui.lightSlide = h('input', { type: 'range', min: '-2', max: String(BRIGHTEST), step: '.1', value: String(S.ev), 'aria-label': 'Brightness', oninput: e => { const v = +e.target.value; byHand(Math.abs(v) < .15 ? 0 : v); } });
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
  /** The person's own zoom. Auto shoot leaves it alone from then on. */
  function zoomTo(v) { if (S.auto && S.zoomAuto) note('Your zoom stays. Lineup only takes the photo now.'); S.zoomAuto = false; moveZoom(v); }
  /** Auto shoot zooms. A tapped subject stays tapped, at its new place. */
  function zoomSelf(v) {
    const k = v / (session.zoom || 1), tap = S.tap && { x: .5 + (S.tap.x - .5) * k, y: .5 + (S.tap.y - .5) * k };
    S.zoomedAt = performance.now(); moveZoom(v); coach.zoomed(k); stillness.reset();
    if (tap && Math.min(tap.x, tap.y, 1 - tap.x, 1 - tap.y) > .03) setTimeout(() => { if (S.gone || S.tap || !ui || !session.live) return; S.tap = tap; tracker.start(video, tap.x, tap.y); drawDot(); }, 450);
  }
  function moveZoom(v) { session.setZoom(v).catch(() => {}).then(() => { if (S.tray === 'zoom') drawTray(); }); if (S.tray === 'zoom') drawTray(); dropTap(); }
  function drawGuide() {
    if (!ui) return;
    const [w, h1] = session.size;
    ui.guide.replaceChildren(S.guides ? overlaySVG(S.overlay, { ratio: w && h1 ? w / h1 : .75, flip: S.flip }) : '');
  }
  /** What it says on the button at the top: the chosen kind, or what Auto detect thinks it is. */
  function drawKind() {
    const b = ui?.kindBtn; if (!b) return; const name = kindName(style), found = own.any && !style.any;
    b.className = 'cam-kind' + (style.any ? ' cam-ask-kind' : found ? ' cam-found' : '') + (b.classList.contains('cam-pulse') ? ' cam-pulse' : '');
    b.setAttribute('aria-label', style.any ? 'What are you taking? Choose a kind of picture' : found ? `Looks like: ${name}. Tap if that is wrong` : `Kind of picture: ${name}. Change it`);
    b.replaceChildren(...style.any ? [h('strong', {}, 'What are you taking?')] : [pic(style.ref), found ? h('span', { class: 'cam-guess' }, h('small', {}, 'Looks like'), h('strong', {}, name)) : h('strong', {}, name), ...found ? [] : [h('span', {}, 'Change')]], icon('chevron-down'));
  }
  /** Auto detect: go on as the kind the camera sees, with its outline and its rules. A guide picked by hand stays. */
  function adopt(id) {
    const next = id ? styleById(id) : own; if (next === style) return;
    style = next; coach.use(style); if (!S.picked) { S.overlay = style.overlays[0]; S.flip = 0; S.turned = false; drawGuide(); }
    drawKind(); if (S.tray === 'guide') drawTray();
  }
  /** The outline of a person stands on the side where the person is, as long as nobody turned it by hand. */
  function sideGuide() {
    const x = S.target?.x; if (S.overlay !== 'beside' || S.turned || x === undefined) return;
    const flip = x < .45 ? 1 : x > .55 ? 0 : S.flip; if (flip !== S.flip) { S.flip = flip; drawGuide(); }
  }
  // ---------- Brightness ----------
  const BRIGHTEST = 1;   // twice the light. More only burns a photo out.
  const evText = v => `${v > 0 ? '+' : '\u2212'}${Math.abs(v).toFixed(1)}`;
  let evNext = null;
  /** Safari can only multiply, which burns bright parts more than the photo does, so the screen shows a little less than the full change. */
  const onScreen = v => v ? `brightness(${2 ** (v * (v > 0 ? .7 : 1) / 2.2)})` : '';
  function byHand(v, slid = false) { S.evSlid = slid; if (S.evAuto) { S.evAuto = false; ui.tray.querySelector('.cam-reset')?.setAttribute('aria-pressed', 'false'); } return setLight(v); }
  /** In stops: +1 is twice as much light. Where the camera can't be told, the picture on screen shows the result and the photo gets it after the shot. */
  async function setLight(v, quiet = false) {
    S.ev = Math.round(Math.min(BRIGHTEST, Math.max(-2, v)) * 10) / 10; if (Math.abs(S.ev) < .05) S.ev = 0;
    if (!S.evHard) video.style.filter = session.ownBrightness ? '' : onScreen(S.ev);
    if (ui) { drawTools(); ui.sunMark.style.top = `${50 - S.ev * 25}%`; ui.dot.classList.toggle('cam-lit', !!S.ev); if (S.tray === 'light' && ui.lightSlide && document.activeElement !== ui.lightSlide) ui.lightSlide.value = S.ev; else if (ui.lightSlide && Math.abs(ui.lightSlide.value - S.ev) > .15) ui.lightSlide.value = S.ev; ui.lightSlide?.setAttribute('aria-valuetext', S.ev ? `${evText(S.ev)} stops` : 'Normal'); }
    if (!quiet && S.ev && !S.evTold && !session.ownBrightness) { S.evTold = true; note('Your photo is saved this way. The original is kept too.'); }
    const busy = evNext !== null; evNext = S.ev; if (busy) return;   // a fast drag only sends the newest value
    while (evNext !== null) { const want = evNext; S.evHard = await session.setBrightness(want); if (evNext === want) evNext = null; }
    video.style.filter = S.evHard ? '' : onScreen(S.ev);
  }

  function gestures(el) {
    // Brightness only follows a clear slide up or down that starts at the tapped spot. A finger that slips while tapping is still a tap.
    const SLIP = 24, NEAR = 110; let slide = null, start = null;
    const atDot = e => { if (!S.tap || !ui) return false; const r = ui.dot.getBoundingClientRect(); return Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < NEAR; };
    const pts = new Map(); let from = null, moved = false, z0 = 1, many = false;
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } if (pts.size === 1) { moved = many = false; slide = null; start = atDot(e); } if (pts.size === 2) { many = true; from = gap(); z0 = session.zoom || 1; } });
    el.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (!moved && Math.hypot(dx, dy) > SLIP) { moved = true; if (start && Math.abs(dy) > Math.abs(dx) * 1.5) slide = { y: e.clientY, ev: S.ev }; } if (slide && pts.size === 1 && !many && S.tap && !handoff && !S.shooting) byHand(slide.ev - (e.clientY - slide.y) / (el.clientHeight * .3), true); if (pts.size === 2) { p.x = e.clientX; p.y = e.clientY; if (session.zoomRange && !handoff) zoomTo(z0 * gap() / from); } });
    const up = e => { if (pts.delete(e.pointerId) && !pts.size && !moved && !many && e.type === 'pointerup') pick(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  function pick(e) {
    if (!S.opened) return;
    const r = ui.finder.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (video.classList.contains('cam-mirror')) x = 1 - x;
    const first = !S.tap; S.tap = { x, y }; S.sharp = null; S.softSince = 0; tracker.start(video, x, y); drawDot(); ui.dot.classList.remove('cam-hit'); void ui.dot.offsetWidth; ui.dot.classList.add('cam-hit');
    if (S.evSlid) { S.evSlid = false; S.evAuto = true; setLight(0, true); if (S.tray === 'light') drawTray(); }   // a new spot starts fresh, so a slide by accident is one tap away from undone
    session.focusAt(x, y).then(ok => { S.focusHard = ok; });
    if (first && !handoff && !S.dragTold) { S.dragTold = true; note('Slide up for brighter, down for darker.'); }
  }
  function dropTap() { S.tap = null; tracker.stop(); drawDot(); }
  function drawDot() { if (!ui) return; ui.dot.hidden = !S.tap; if (S.tap) { const sx = video.classList.contains('cam-mirror') ? 1 - S.tap.x : S.tap.x; ui.dot.classList.toggle('cam-left', sx > .76); ui.focusWord.textContent = S.sharp === null ? '' : S.sharp ? 'Sharp' : 'Not sharp yet'; ui.dot.classList.toggle('cam-soft', S.sharp === false); ui.dot.style.left = (video.classList.contains('cam-mirror') ? 1 - S.tap.x : S.tap.x) * 100 + '%'; ui.dot.style.top = S.tap.y * 100 + '%'; } }

  // ---------- Level ----------
  // A line to straighten the horizon helps with views and buildings. For the rest, how the phone is held is nobody's business.
  const hasLevel = () => !!style.coach.strictLevel || style.coach.pitch === 'down';
  let levelOk = false;
  function drawLevel(t) {
    if (!ui || S.gone) return;
    if (needsAsk) { needsAsk = false; ui.levelAsk.hidden = true; drawTools(); }
    const show = settings().level && hasLevel() && S.opened && t.pitch < 60 && t.flat === (style.coach.pitch === 'down');
    ui.level.hidden = !show; if (!show) return;
    levelOk = isLevel(t, style.coach.strictLevel) || (levelOk && Math.abs(t.flat ? Math.hypot(t.flatX, t.flatY) / 2 : t.roll) < 2);
    ui.level.classList.toggle('cam-flat', t.flat); ui.level.classList.toggle('cam-ok', levelOk);
    const line = ui.level.children[1];
    line.style.transform = t.flat ? `translate(${Math.max(-50, Math.min(50, t.flatX * 2.5))}px,${Math.max(-50, Math.min(50, -t.flatY * 2.5))}px)` : `rotate(${levelOk ? 0 : t.roll}deg)`;
    const text = levelOk ? (t.flat ? 'Flat' : 'Level') : ''; if (ui.level.lastChild.textContent !== text) ui.level.lastChild.textContent = text;
  }

  // ---------- Coaching loop ----------
  /** What the whole picture is like. Every third look is enough: a place doesn't change as fast as a dog. */
  let scene = null, turn = 0, scenes = 'off';
  async function place() {
    if (scenes === 'off') { scenes = 'loading'; loadScenes().then(() => { scenes = 'on'; }, e => { console.warn('Scenes are off', e); scenes = 'failed'; }); }
    if (scenes === 'on' && turn++ % 3 === 0) scene = sceneOf(await gist(video)); return scene;
  }
  /** Someone else is holding the phone: they always get instructions. */
  const helping = () => handoff || settings().coachLive || S.auto;
  /** Sentences are optional, except for someone who was just handed the phone. */
  const written = () => handoff || settings().coachWords;
  const wantsObjects = own.any || ['person', 'pet', 'object'].includes(style.coach.target);
  function startLoop() {
    stopLoop(); looping = true; const mine = loop; let looks = 0, gap = 140, tip = 0, tipAt = -Infinity, seen = true;
    if (S.vision === null && helping() && (own.scenes || own.coach.target !== 'none')) { S.vision = 'loading'; loadVision({ objects: wantsObjects }).then(() => { S.vision = 'on'; }, e => { console.warn('Live detection is off', e); S.vision = 'failed'; }); }
    const tick = async () => {
      if (mine !== loop || S.gone) return;
      const t0 = performance.now();
      if (!document.hidden && !S.shooting && session.live && video.readyState >= 2) {
        try {
          const live = helping() && !heldSideways(), found = live && S.vision === 'on' ? await detect(video, { objects: wantsObjects, fine: coach.style.coach.target === 'people' || (!seen && ['face', 'person'].includes(coach.style.coach.target)) }) : { faces: [], objects: [] };
          if (mine !== loop || !ui) return;
          if (own.any && live && S.vision === 'on') {
            const where = await place(); if (mine !== loop || !ui) return;
            adopt(guess.update({ ...found, tap: S.tap, pitch: motion?.tilt?.pitch ?? null, scene: where, bright: S.light?.brightness ?? null }, performance.now()));
          }
          seen = found.faces.length > 0;   // nobody found: the next look searches harder, for a small face far away
          if (S.tap) { const p = tracker.step(video); if (p) S.tap = p; else S.tap = null; if (S.tap && ++looks % 3 === 0) checkFocus(); drawDot(); }
          const face = [...found.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0], t = coach.target, chosen = t?.face;
          const thing = t?.box && (['object', 'pet'].includes(coach.style.coach.target) || (!face && coach.style.coach.target === 'person')) ? { x: t.box.x + t.box.w * .2, y: t.box.y + t.box.h * .2, w: t.box.w * .6, h: t.box.h * .6 } : null;   // its middle, without the background
          S.light = measure(video, thing || (chosen && found.faces.length ? found.faces.reduce((a, f) => Math.hypot(f.x - chosen.x, f.y - chosen.y) < Math.hypot(a.x - chosen.x, a.y - chosen.y) ? f : a) : face));
          S.light.thing = null; if (thing) { S.light.thing = S.light.subject; S.light.subject = null; }
          if (S.ev && !S.evHard) for (const k of ['brightness', 'subject', 'thing']) if (S.light[k] !== null) S.light[k] = Math.min(1, S.light[k] * 2 ** (S.ev / 2.2));   // the coach judges what the photo will be
          let settling = false;
          if (S.evAuto) { const v = autoLight(S.ev, S.light, coach.style, session.ownBrightness); settling = v !== S.ev; if (settling) setLight(v, true); }
          const range = session.zoomRange, plan = S.zoomPlan = live && S.auto && S.zoomAuto && range && !session.selfie && !S.shooting ? zoomer.update({ target: S.target, coach: coach.style.coach, zoom: session.zoom, stops: zoomStops(range), base: style.zoom }, performance.now()) : null;
          const see = { ...found, zoom: plan, light: settling ? null : S.light, tilt: motion?.tilt || null, shake: motion?.shake ?? null, selfie: session.selfie, tap: S.tap, vision: S.vision === 'on' };
          if (plan?.go) zoomSelf(plan.go);
          if (live) {
            let m = coach.update(see, performance.now()); S.target = coach.target; sideGuide();
            // Without a subject the app can't know what matters, so it says nothing instead of "Ready". Views don't need one.
            if (m?.ok && !S.target && S.vision !== 'failed' && (style.any || coach.style.coach.target !== 'none')) { m = { ...m, ok: false, id: 'open', kind: 'tip', text: '' }; if (S.auto && !tapTold && performance.now() - S.openedAt > 2500) { tapTold = true; note('Tap what you want to photograph, or press the button.'); } }
            if (m?.ok && plan?.to) m = { ...m, ok: false, id: 'open', kind: 'tip', text: '' };   // about to zoom: not ready yet
            if (m?.ok && S.auto) m = { ...m, text: 'Ready. Hold still.' };
            if (m?.id === 'open') show(m);
            else if (m?.kind === 'tip' && !handoffDone()) { if (performance.now() - tipAt > 7000) { show({ text: S.vision === 'loading' ? style.steps[0] : style.steps[tip++ % style.steps.length], ok: false, id: 'tip' }); tipAt = performance.now(); } }
            else if (m) { show(m); tipAt = -Infinity; }
            drawSign(m, see, S.auto ? autoLook(m, see, settling) : null);
          } else { S.target = null; show({ text: '', ok: false, id: 'none' }); drawSign(null); }
        } catch (e) { console.warn(e); if (++S.errors > 5) S.vision = 'failed'; }
      }
      const took = performance.now() - t0; gap = Math.min(700, gap * .7 + Math.max(140, took * 2.2) * .3);   // slow phone: look less often
      setTimeout(tick, Math.max(30, gap - took));
    };
    S.errors = 0; tick();
  }
  let arrowsTold = false, tapTold = false, lockTold = false;
  /** Rotation lock is on and the phone is held sideways: faces lie on their side for the coach, so it stays quiet instead of asking for odd things. Views have no faces, so there Auto goes on. */
  function heldSideways() {
    const q = motion?.quarter || 0, now = performance.now(); if (!q || (style.coach.target === 'none' && !style.any)) { S.turnedAt = 0; return false; }
    S.turnedAt ||= now; if (now - S.turnedAt < 1200) return false;   // the page may still be turning along
    if (!lockTold && q !== 2 && S.auto) { lockTold = true; note('Press the button for this one. Auto shoot can\'t see sideways while rotation lock is on.'); }
    auto.reset(); app.style.setProperty('--auto', 0); return true;
  }
  /** Lined up, still and sharp for a moment: take it. A ring fills up meanwhile, so it never comes as a surprise. */
  function autoLook(m, see, settling) {
    const need = coach.style.coach.target !== 'none' || style.any, lost = S.vision === 'failed', b = S.target?.box, now = performance.now();
    // The light still settling, or a face lost for one look, only pauses the wait.
    const ok = !!m && !settling && (m.ok ? coach.sure && (!need || !!S.target || lost) : lost && m.id === 'manual');
    const r = auto.update({ ok, slow: !need || lost, zoom: session.zoom || 1, shake: see.shake, ...stillness.look(video), sharp: measure(video, b || (S.tap ? { x: S.tap.x - .07, y: S.tap.y - .05, w: .14, h: .1 } : undefined)).sharpness,
      busy: !!S.zoomPlan?.to || now - S.zoomedAt < 900 || S.vision === 'loading' || S.more || S.tray !== 'zoom' || !!S.stopTimer || handoffDone() || S.light?.brightness < .04 || !!S.sharing || !!document.querySelector('dialog[open]') }, now);
    app.style.setProperty('--auto', r.p.toFixed(3)); if (r.fire) press(true); return r.why;
  }
  function setAuto(v) {
    S.auto = v; S.zoomAuto = true; zoomer.reset(); setSetting('auto', v); auto.reset(); stillness.reset(); coach.reset(); app.style.setProperty('--auto', 0); drawTools(); if (v && !looping) startLoop();
    note(v ? 'Hold still. Lineup zooms and takes the photo.' : 'Auto shoot is off. Tap the big button.');
  }
  function drawSign(m, see, why = null) {
    if (handoffDone()) return;
    const range = handoff ? null : session.zoomRange;
    let sign = m && signFor(m, { target: S.target, selfie: see.selfie, zoom: session.zoom, stops: S.zoomPlan ? [] : zoomStops(range), base: style.zoom, stuck: performance.now() - coach.since }, coach.style);
    // Arrows can be switched off in Settings. Auto then still says when it is ready.
    if (sign && sign.type !== 'ok' && !handoff && !settings().coachLive) sign = null;
    if (sign?.type === 'ok' && S.auto) sign = { ...sign, word: auto.armed ? 'Ready, hold still' : 'Got it' };
    if (why === 'still') sign = HOLD_STILL;
    if (!sign && S.vision === 'loading' && m?.kind === 'tip') sign = { type: 'badge', icon: 'focus', word: 'Getting the arrows ready' };
    if (S.vision === 'failed' && m?.kind === 'tip' && !written() && !arrowsTold) { arrowsTold = true; note('Arrows can\'t run on this phone. Use the white lines.'); }
    ui.signs.draw(sign, { mirrored: video.classList.contains('cam-mirror'), words: !written() || !!sign?.lens || sign?.type === 'ok' });
    ui.finder.classList.toggle('cam-signing', !!sign && sign.type !== 'ok' && m?.id !== 'flat');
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
  /** self: taken by Auto. It has waited for the right moment already, so no countdown. */
  async function press(self = false) {
    self = self === true; if (S.stopTimer) return S.stopTimer();          // a second tap cancels the countdown
    if (S.shooting || !S.opened || !ui || opening || ui.shutter.disabled) return;
    if (!session.live) return resume();             // paused by a call or another app: a photo now would be black
    if (S.timer && !handoff && !self) {
      let stop = false; S.stopTimer = () => { stop = true; }; ui.shutter.setAttribute('aria-label', 'Cancel the timer'); ui.count.hidden = false;
      const end = performance.now() + S.timer * 1000;
      while (!stop && !S.gone) { const left = Math.ceil((end - performance.now()) / 1000); if (left <= 0) break; if (ui.count.textContent !== String(left)) ui.count.textContent = left; await wait(60); }
      S.stopTimer = null; if (S.gone || !ui) return;
      ui.count.hidden = true; ui.count.textContent = ''; ui.shutter.setAttribute('aria-label', 'Take photo');
      if (stop || document.hidden) return;
    }
    S.shooting = true; const saves = [], box = S.target?.box || null, live = self ? measure(video, box || undefined).sharpness : 0;
    auto.taken(performance.now()); stillness.mark(); app.style.setProperty('--auto', 0);
    try {
      const n = handoff && S.burst ? 3 : 1;
      for (let i = 0; i < n && !S.gone; i++) {
        blink();
        const fire = !handoff && S.flash !== 'off' && session.canFlash() && advice().fire;
        ui.shutter.classList.add('cam-busy');
        const quarter = motion?.quarter || 0;
        let shot = await session.capture({ flash: fire }); if (self) shot = await clearer(shot, box, live, fire);
        saves.push(keep({ ...shot, quarter })); if (n > 1 && i < n - 1) await wait(350);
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
    if (self) { showThumb(rec); note('Got it. Move or change your pose for another.'); return; }
    if (settings().coachAfter) return go(`#/photo/${rec.id}?fresh=1`);
    showThumb(rec);
  }
  function blink() { ui.blink.classList.remove('cam-go'); void ui.blink.offsetWidth; ui.blink.classList.add('cam-go'); try { navigator.vibrate?.(12); } catch { /* optional */ } }
  const unsaved = [];
  /** Nobody chose this exact moment, so Auto checks the photo itself. A blurred one is taken again, and the sharper one is kept. */
  async function clearer(shot, box, live, flash) {
    // A selfie may be saved mirrored, so look on both sides for the face.
    const sides = box ? [box, { ...box, x: 1 - box.x - box.w }] : [undefined];
    const score = async s => { const c = await scaled(s.blob, 1600); try { return Math.max(...sides.map(b => measure(c, b).sharpness)); } finally { c.width = c.height = 0; } };
    try { const a = await score(shot); if (a >= .1 || live < .12 || S.gone || !session.live) return shot; const again = await session.capture({ flash }); return await score(again) > a ? again : shot; }
    catch (e) { console.warn('Kept the first one', e); return shot; }
  }
  /** Store the untouched file. If the phone refuses, the photo is offered for saving, never dropped. */
  async function keep(shot) {
    try {
      if (shot.quarter % 2) shot.blob = await turnedUpright(shot.blob, shot.quarter, session.facing === 'user', innerWidth > innerHeight);
      const rec = await addPhoto(shot.blob, { source: 'camera', styleId: saveAs(), capture: { method: shot.method, stream: shot.stream, flash: shot.flash } });
      if (S.ev && !S.evHard && !(S.evAuto && Math.abs(S.ev) < .15)) await applyLight(rec, S.ev);
      const shape = (a, b) => Math.max(a, b) / Math.min(a, b);
      if (shot.method === 'photo' && !S.gone && Math.abs(shape(rec.w, rec.h) - shape(...shot.stream)) > .04) toast('The photo shows a little more around the edges than the screen did.', { ms: 5000 });
      if (shot.method === 'frame' && !S.gone && !moment && !sizeTold) { sizeTold = true; toast(`Saved from the live view at ${rec.w} x ${rec.h}. Your camera app gives more detail.`, { ms: 5000 }); }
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
  function showThumb(rec) { ui.side.querySelector('.cam-like')?.remove(); ui.thumb.hidden = false; ui.thumb.href = `#/photo/${rec.id}?fresh=1`; ui.thumb.setAttribute('aria-label', `See your last photo, ${rec.w} by ${rec.h} pixels`); ui.thumb.replaceChildren(h('img', { src: thumbSrc(rec), alt: '' }));
    app.querySelector('.cam-share')?.remove(); const b = shareButton(rec, 'cam-share'); if (b) { ui.side.before(b); setTimeout(() => b.remove(), 12000); } }
  /** A Share button for a photo that was just taken, or null where the phone has no share menu. The file is ready before the tap. */
  function shareButton(rec, cls) {
    const file = fileFor(rec); if (!sharing(file)) return null;
    return h('button', { type: 'button', class: cls, onclick: async () => { S.sharing = true; try { if (await shareFiles([file]) === 'shared') { await markSaved([rec.id]); toast('Shared'); } } catch (e) { toast(e.message); } S.sharing = false; } }, icon('share'), 'Share');
  }
  /** After a shot from an occasion: keep it and go on, or take it again. Feedback and editing stay in Photos. */
  function review(rec) {
    stopLoop(); window.speechSynthesis?.cancel();
    const run = runOf(moment.id); run.photos[step] = rec.id; run.draft = null; keepRun(run);
    const next = nextShot(moment, run, step + 1), n = Object.keys(run.photos).length, big = URL.createObjectURL(rec.edited?.blob || rec.blob); bin.push(() => URL.revokeObjectURL(big));
    const panel = h('div', { class: 'cam-thanks cam-review', role: 'dialog', 'aria-label': 'Your photo' }, h('img', { src: big, alt: 'The photo you just took' }),
      n === 1 && rec.capture?.method === 'frame' ? h('p', { class: 'small' }, `Taken at ${rec.w} x ${rec.h}. Your camera app gives more detail.`) : null,
      h('div', { class: 'stack tight' },
        h('button', { type: 'button', class: 'btn primary wide', onclick: () => go(next < 0 ? `#/moment/${moment.id}/done` : shotURL(moment, next)) }, next < 0 ? [icon('sparkles'), 'Make my post'] : ['Next: ' + moment.shots[next].name.toLowerCase(), icon('chevron-right')]),
        h('div', { class: 'cam-two' }, h('button', { type: 'button', class: 'btn', onclick: () => { panel.remove(); ui.shutter.focus({ preventScroll: true }); coach.reset(); auto.reset(); resume(); } }, icon('rotate-ccw'), 'Again'), shareButton(rec, 'btn'),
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

  /** First use: one question, over the camera. Closing it means "any photo". */
  function firstChoice() {
    let picked = false; const done = k => { picked = true; setSetting('kindAsked', true); if (k !== own.id) swap(k); };
    kindSheet(null, done, true).closed.then(() => { if (!picked && !S.gone) done('any'); });
  }
  /** Everything the phone has to ask, it asks here, so nothing interrupts later. iPhone only lets a page ask for motion from a tap,
   *  and forgets the answer when Safari closes, so there it takes one tap each time Lineup opens. */
  async function begin() {
    if (!moment) rememberShot({ id: own.id, overlay: S.overlay, flip: S.flip });
    const first = !settings().welcomed, moves = (settings().level || settings().coachLive) && !settings().motionNo && await motionOpen();
    if (S.gone) return; if (!first && !moves) return start(false);
    const why = (ic, name, text) => h('li', {}, icon(ic), h('span', {}, h('strong', {}, name), text));
    const startBtn = h('button', { type: 'button', class: 'btn primary wide', onclick: () => { startBtn.disabled = true; navigator.storage?.persist?.().catch(() => {}); start(true); } }, icon('camera'), 'Start');
    app.replaceChildren(h('div', { class: 'cam-panel cam-open' }, h('div', { class: 'cam-panel-top' }, moment ? iconBtn('x', 'Close', leave) : iconBtn('menu', 'Menu', () => menuSheet(), { 'aria-haspopup': 'dialog' })),
      h('div', { class: 'cam-open-text' }, h('h1', {}, 'Tap Start, then Allow'),
        h('ul', { class: 'cam-why' }, moves && why('ruler', 'Motion', 'Checks that the phone is level and still'), why('camera', 'Camera', 'Shows your picture on the screen')),
        h('p', { class: 'small quiet' }, 'Your photos stay on this phone.')), startBtn));
  }
  if (styleById(id) && !settings().kindAsked) setSetting('kindAsked', true);
  if (handoff) handoffSetup();
  else if (isDesktop()) desktopFirst();
  else begin();

  return () => {
    S.gone = true; S.stopTimer?.(); stopLoop(); session.park(); motion?.stop(); tracker.stop(); wake?.release?.().catch?.(() => {});
    window.speechSynthesis?.cancel(); if (thumbUrl) URL.revokeObjectURL(thumbUrl); bin.forEach(f => f()); document.body.classList.remove('cam-on'); ui = null;
  };
}
