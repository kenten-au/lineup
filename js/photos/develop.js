// The light and color screen. Everything is drawn from the untouched photo, and nothing is saved until Done.
import { h, icon, iconBtn, toast, confirmSheet } from '../ui.js';
import { makeCanvas } from '../images.js';
import { loadVision, detect } from '../vision.js';
import { createRenderer, guideFor } from './develop-gl.js';
import { study, maskAt, maskFor, placeFor, renderEdit } from './develop-render.js';
import { TABS, CONTROLS, LOOKS, PAIRS, NEW_EDIT, values, withValue, isPlain, lookById, controlById, portable, usesSubject } from './looks.js';

const LAST = 'lineup.look', clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const readLast = () => { try { const v = JSON.parse(localStorage.getItem(LAST)); return v && typeof v.look === 'string' && v.delta ? v : null; } catch { return null; } };
const SCENERY = new Set(['dining table', 'chair', 'couch', 'bed', 'bench']);

/** Opens the screen. Resolves to { blob, light, reduced }, { unchanged: true } or null when cancelled. */
export async function openDevelop(blob, { crop = null, light = null } = {}) {
  let edit = { ...NEW_EDIT, ...light, delta: { ...light?.delta } }, s = null, gl = null, guide = null, result = null, gone = false, tab = 'looks', active = { light: 'exposure', subject: 'light', color: 'warmth', finish: 'clarity' };
  const start = JSON.stringify(edit), past = [], fresh = id => ({ look: id, strength: 100, delta: {}, pair: null });
  // "Last used" is only worth offering when it differs from the looks in the row and from this photo's own edit.
  const was = readLast(), last = was && ![fresh(was.look), portable(edit)].some(e => JSON.stringify(e) === JSON.stringify(was)) ? was : null;
  const stage = h('div', { class: 'dv-stage' }, h('span', { class: 'busy' })), panel = h('div', { class: 'dv-body' }), status = h('p', { class: 'dv-status', role: 'status', hidden: true });
  const ring = h('i', { class: 'dv-ring', hidden: true }), sun = h('button', { type: 'button', class: 'dv-sun', hidden: true, 'aria-label': 'Where the light comes from. Drag it, or use the arrow keys.' }, icon('sun')), tag = h('span', { class: 'ph-tag', hidden: true }, 'Original');
  const undo = iconBtn('undo-2', 'Undo', () => { if (past.length) { edit = JSON.parse(past.pop()); refresh(true); } }, { disabled: true }), hold = iconBtn('eye', 'Hold to see the original', null);
  const done = h('button', { type: 'button', class: 'btn primary', disabled: true, onclick: finish }, 'Done');
  const tabs = h('div', { class: 'dv-tabs', role: 'group', 'aria-label': 'What to change' }, TABS.map(([id, name]) => h('button', { type: 'button', dataset: { t: id }, 'aria-pressed': 'false', onclick: () => { tab = id; drawPanel(); marks(); } }, name)));
  const d = h('dialog', { class: 'dv', 'aria-label': 'Light and color', tabindex: '-1', autofocus: true }, h('div', { class: 'dv-in' },
    h('div', { class: 'dv-head' }, iconBtn('x', 'Close without changing', close), undo, h('h2', {}, 'Light and color'), hold, done), stage, h('div', { class: 'dv-panel' }, panel, tabs)));

  d.addEventListener('keydown', () => { d.dataset.keys = ''; }); d.addEventListener('pointerdown', () => { delete d.dataset.keys; });
  // ---------- Picture ----------
  let frame = 0, comparing = false, glow = 0, fit = { l: 0, t: 0, w: 1, h: 1 };
  const now = () => values(edit, s.facts), size = () => { const k = Math.min(1, 1200 / Math.max(s.small.width, s.small.height)); return [Math.round(s.small.width * k), Math.round(s.small.height * k)]; };
  const draw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); }); };
  function paint() {
    if (!gl || gone) return; const [width, height] = size();
    if (gl.lost) { toast('The picture stopped drawing. Close this screen and open it again.'); return; }
    const plain = values({ ...NEW_EDIT }, s.facts); gl.draw(comparing ? plain : now(), placeFor(edit, s.facts), { width, height, show: comparing ? 0 : glow });
  }
  function layout() {
    if (!gl) return; const b = stage.getBoundingClientRect(), k = Math.min(b.width / s.small.width, b.height / s.small.height);
    fit = { w: s.small.width * k, h: s.small.height * k }; fit.l = (b.width - fit.w) / 2; fit.t = (b.height - fit.h) / 2;
    Object.assign(gl.canvas.style, { width: fit.w + 'px', height: fit.h + 'px', left: fit.l + 'px', top: fit.t + 'px' }); marks();
  }
  function marks() {
    if (!s) return; const v = now(), here = tab === 'looks' || tab === 'subject', p = placeFor(edit, s.facts), put = (el, [x, y]) => { el.style.left = fit.l + x * fit.w + 'px'; el.style.top = fit.t + y * fit.h + 'px'; };
    for (const r of stage.querySelectorAll('.dv-more')) r.remove(); if (here && !comparing && usesSubject(v)) for (const q of edit.also || []) { const r = h('i', { class: 'dv-ring dv-more' }); put(r, q); stage.append(r); }
    ring.hidden = !here || comparing || !(usesSubject(v) || tab === 'subject'); sun.hidden = !here || comparing || !v.beam; put(ring, p.subject); put(sun, p.sun);
  }
  const compare = on => { comparing = on; tag.hidden = !on; hold.setAttribute('aria-pressed', String(on)); marks(); draw(); };

  // ---------- Subject ----------
  let turn = 0, ready = false, adding = false;
  const say = (text, ms = 0) => { status.textContent = text; status.hidden = !text; clearTimeout(say.t); if (ms) say.t = setTimeout(() => { status.hidden = true; }, ms); };
  function reguide(mask) { const p = placeFor(edit, s.facts); guide = guideFor(s.prep, mask, p); gl.setGuide(guide); }
  async function aim(point, { show = false, also = [], add = false } = {}) {
    const mine = ++turn; edit = add ? { ...edit, also: [...(edit.also || []), point].slice(-7) } : { ...edit, subject: point, also }; if (!add) reguide(null); marks(); draw(); say(ready ? 'Finding the edges of your subject' : 'Getting ready to find your subject. The first time takes a little longer.');
    if (add && !await maskAt(s, point)) { if (gone || mine !== turn) return; edit = { ...edit, also: edit.also.filter(p => p !== point) }; marks(); return say('Lineup couldn\'t outline that. Tap the middle of the person or thing.', 5000); }
    const mask = await maskFor(s, edit); if (gone || mine !== turn) return; ready = true;
    if (mask) { let n = 0; for (const v of mask.data) n += v; const [w, hh] = size(), short = Math.min(w, hh); edit = { ...edit, reach: clamp(Math.sqrt(n / mask.data.length * w * hh) / short * .62, .12, .6) }; }
    say(mask ? '' : 'Lineup couldn\'t outline that, so it uses a soft oval. Tap another spot to try again.', mask ? 0 : 5000);
    reguide(mask); if (show && mask) flash(); draw(); thumbs();
  }
  function flash() { const t0 = performance.now(), step = t => { const p = (t - t0) / 900; glow = p < 1 && !gone ? Math.sin(Math.PI * clamp(p)) * .85 : 0; paint(); if (p < 1 && !gone) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  async function guess() {
    try {
      await loadVision({ objects: true }); const { faces, objects } = await detect(s.small, { objects: true, fine: true });
      const near = faces.filter(f => f.score > .7 && f.h > faces[0].h * .55).slice(0, 5).map(f => [f.x + f.w / 2, clamp(f.y + f.h * .5)]); if (near.length) return near;
      const o = objects.filter(x => !SCENERY.has(x.label)).sort((a, b) => b.w * b.h * b.score - a.w * a.h * a.score)[0]; if (o) return [[o.x + o.w / 2, o.y + o.h / 2]];
    } catch (e) { console.warn(e); }
    return [[.5, .55]];
  }

  // ---------- Panel ----------
  const remember = () => { const j = JSON.stringify(edit); if (past.at(-1) !== j) past.push(j); if (past.length > 60) past.shift(); undo.disabled = false; };
  const change = next => { edit = next; undo.disabled = !past.length; draw(); marks(); };
  function refresh(all) { undo.disabled = !past.length; if (all) { const mine = ++turn; reguide(null); if (edit.subject) maskFor(s, edit).then(m => { if (!gone && mine === turn) { reguide(m); draw(); thumbs(); } }); } drawPanel(); marks(); draw(); }
  let thumbEls = new Map(), thumbAt = 0;
  function thumbs() {
    clearTimeout(thumbAt); thumbAt = setTimeout(() => {
      if (gone || !gl || !thumbEls.size) return; const k = 176 / Math.min(...size()), [w, hh] = size().map(v => Math.round(v * k));
      for (const [c, e] of thumbEls) { gl.draw({ ...values({ ...edit, ...e }, s.facts), blur: 0, grain: 0 }, placeFor(edit, s.facts), { width: w, height: hh }); const g = c.getContext('2d'), side = Math.min(w, hh); g.drawImage(gl.canvas, (w - side) / 2, (hh - side) / 2, side, side, 0, 0, c.width, c.height); }
      paint();
    }, 30);
  }
  function slider(id, name, min, max, value, onset, extra = {}) {
    const out = h('output', {}), show = v => { out.textContent = min < 0 && v > 0 ? '+' + Math.round(v) : String(Math.round(v)); input.style.setProperty('--at', `${(v - min) / (max - min) * 100}%`); input.style.setProperty('--zero', `${-min / (max - min) * 100}%`); };
    let held = false;
    const input = h('input', { type: 'range', min, max, step: 1, value: Math.round(value), 'aria-label': name, oninput: () => { if (!held) { held = true; remember(); } let v = +input.value; if (min < 0 && Math.abs(v) < 3) v = 0; show(v); onset(v); }, onchange: () => { held = false; extra.after?.(); } });
    const el = h('div', { class: 'dv-row', dataset: { id } }, h('span', { class: 'dv-name' }, name), input, out, extra.reset ? iconBtn('rotate-ccw', `Reset ${name.toLowerCase()}`, () => { remember(); const v = extra.reset(); input.value = v; show(v); onset(v); extra.after?.(); }) : null, extra.text ? h('span', { class: 'dv-text' }, extra.text) : null);
    show(value); return el;
  }
  function drawPanel() {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.t === tab)); if (!s) return; thumbEls = new Map(); const v = now();
    if (tab === 'looks') {
      const keep = panel.querySelector('.dv-looks')?.scrollLeft, same = last && JSON.stringify(last) === JSON.stringify(portable(edit));
      const list = [...LOOKS.map(l => ({ e: fresh(l.id), name: l.name, on: edit.look === l.id && !same })), ...(last ? [{ e: last, name: 'Last used', on: same }] : [])];
      const chips = h('div', { class: 'dv-looks', role: 'group', 'aria-label': 'Looks' }, list.map(({ e, name, on }) => { const c = makeCanvas(132, 132); thumbEls.set(c, e); return h('button', { type: 'button', 'aria-pressed': String(!!on), onclick: () => { remember(); edit = { ...edit, ...e, delta: { ...e.delta } }; drawPanel(); marks(); draw(); panel.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); } }, c, h('span', {}, name)); }));
      const look = lookById(edit.look);
      panel.replaceChildren(chips, h('p', { class: 'dv-why' }, look.why), ...(look.id === 'none' ? [h('p', { class: 'dv-why quiet' }, 'Tap your subject on the photo first. Then pick a look.')] : [slider('strength', 'Strength', 0, 100, edit.strength, n => change({ ...edit, strength: n }))])); 
      const at = keep === undefined && chips.querySelector('[aria-pressed=true]')?.getBoundingClientRect(), row = chips.getBoundingClientRect();   // opening the tab brings the chosen look into view
      chips.scrollLeft = at ? at.left - row.left - (row.width - at.width) / 2 : keep || 0; thumbs(); return;
    }
    const mine = CONTROLS.filter(c => c.tab === tab), text = h('p', { class: 'dv-why dv-one' });
    const changed = c => Math.round(now()[c.id]) !== 0;
    const chips = h('div', { class: 'chips dv-chips', role: 'group', 'aria-label': 'Control' }, mine.map(c => h('button', { type: 'button', class: 'chip', dataset: { id: c.id }, onclick: () => { active[tab] = c.id; pickOne(); marks(); } }, c.name)));
    const rows = mine.map(c => slider(c.id, c.name, c.min, c.max, v[c.id], n => { change(withValue(edit, s.facts, c.id, n)); dots(); }, { text: c.text, reset: () => values({ ...edit, delta: { ...edit.delta, [c.id]: 0 } }, s.facts)[c.id] }));
    const pairs = tab === 'color' ? h('div', { class: 'chips dv-pairs', role: 'group', 'aria-label': 'Color pair' }, PAIRS.map(p => h('button', { type: 'button', class: 'chip', dataset: { p: p.id }, onclick: () => { remember(); change({ ...edit, pair: p.id }); if (!now().tone) { change(withValue(edit, s.facts, 'tone', 45)); return drawPanel(); } pickOne(); } }, h('i', { style: { background: `linear-gradient(90deg,hsl(${p.dark} 55% 32%) 50%,hsl(${p.bright} 85% 66%) 50%)` } }), p.name))) : null;
    const dots = () => { for (const c of chips.children) c.classList.toggle('dv-set', changed(controlById(c.dataset.id))); };
    function pickOne() {
      const c = controlById(active[tab]); for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.id === c.id)); for (const r of rows) r.classList.toggle('on', r.dataset.id === c.id);
      if (pairs) { pairs.classList.toggle('on', c.id === 'tone'); const at = now().pair.id; for (const b of pairs.children) b.setAttribute('aria-pressed', String(b.dataset.p === at && now().tone > 0)); }
      text.textContent = c.id === 'tone' && now().tone > 0 ? now().pair.why : c.text;
    }
    const tapHint = tab === 'subject' ? h('div', { class: 'dv-pick' }, h('span', {}, 'Tap the photo to'), [['choose the subject', false], ['add another', true]].map(([t, on]) => h('button', { type: 'button', class: 'dv-mode', 'aria-pressed': String(adding === on), onclick: e => { adding = on; for (const b of e.currentTarget.parentNode.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, t))) : null;
    panel.replaceChildren(chips, ...(pairs ? [pairs] : []), h('div', { class: 'dv-rows' }, rows), text, ...(tapHint ? [tapHint] : [])); pickOne(); dots();
  }

  // ---------- Touch ----------
  let press = null; const where = e => { const b = stage.getBoundingClientRect(); return [(e.clientX - b.left - fit.l) / fit.w, (e.clientY - b.top - fit.t) / fit.h]; };
  stage.addEventListener('pointerdown', e => { if (!gl || e.button || e.target.closest('button')) return; stage.setPointerCapture(e.pointerId); press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press && (press.held = true, compare(true)); }, 320) }; });
  stage.addEventListener('pointermove', e => { if (press && !press.held && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) { clearTimeout(press.t); press.moved = true; } });
  const lift = e => { const p = press; press = null; if (!p) return; clearTimeout(p.t); if (p.held) return compare(false); const at = where(e); if (e.type !== 'pointerup' || p.moved || at.some(v => v < 0 || v > 1)) return; remember(); aim(at, { show: true, add: adding && tab === 'subject' }); };
  stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift); stage.addEventListener('contextmenu', e => e.preventDefault());
  sun.addEventListener('pointerdown', e => { e.preventDefault(); sun.focus({ preventScroll: true }); sun.setPointerCapture(e.pointerId); remember(); const mv = ev => change({ ...edit, sun: where(ev).map(v => clamp(v)) }), up = () => { sun.removeEventListener('pointermove', mv); sun.removeEventListener('pointerup', up); sun.removeEventListener('pointercancel', up); thumbs(); }; sun.addEventListener('pointermove', mv); sun.addEventListener('pointerup', up); sun.addEventListener('pointercancel', up); });
  sun.addEventListener('keydown', e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return; e.preventDefault(); if (!e.repeat) remember(); const p = placeFor(edit, s.facts).sun; change({ ...edit, sun: [clamp(p[0] + v[0] * .03), clamp(p[1] + v[1] * .03)] }); });
  hold.addEventListener('pointerdown', e => { hold.setPointerCapture(e.pointerId); compare(true); }); for (const t of ['pointerup', 'pointercancel', 'blur']) hold.addEventListener(t, () => comparing && compare(false));
  hold.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); compare(true); } }); hold.addEventListener('keyup', () => comparing && compare(false)); hold.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- Finish ----------
  const same = () => { const a = JSON.parse(start), look = e => JSON.stringify([portable(e), usesSubject(values(e, s.facts)) ? [e.subject, e.also, e.sun] : 0]); return look(a) === look(edit); };
  async function close() { if (s && !done.dataset.busy && !same() && !await confirmSheet({ title: 'Leave without keeping the changes?', body: 'Your photo stays as it was before you opened this screen.', yes: 'Leave', no: 'Keep editing' })) return; if (!done.dataset.busy && d.open) d.close(); }
  async function finish() {
    if (done.dataset.busy) return; if (same() || (!light && isPlain(edit, s.facts))) { result = { unchanged: true }; return d.close(); }
    done.dataset.busy = '1'; done.disabled = true; done.replaceChildren(h('span', { class: 'busy' }), 'Making it'); await new Promise(r => setTimeout(r, 40));
    try {
      const plain = isPlain(edit, s.facts), out = await renderEdit(blob, { crop, light: plain ? null : edit }, s);
      if (out) { if (!plain) try { localStorage.setItem(LAST, JSON.stringify(portable(edit))); } catch { /* private mode */ } result = { ...out, light: plain ? null : edit }; return d.close(); }
    } catch (e) { console.error(e); toast(e.message); }
    delete done.dataset.busy; done.disabled = false; done.replaceChildren('Done');
  }

  // ---------- Open ----------
  document.body.append(d); d.showModal(); drawPanel(); d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  const ro = new ResizeObserver(() => { layout(); }), leave = () => { delete done.dataset.busy; if (d.open) d.close(); }; addEventListener('hashchange', leave);
  const closed = new Promise(r => d.addEventListener('close', () => { gone = true; ro.disconnect(); removeEventListener('hashchange', leave); cancelAnimationFrame(frame); clearTimeout(thumbAt); clearTimeout(say.t); gl?.free(); if (s) s.small.width = s.small.height = 0; d.remove(); r(result); }, { once: true }));
  try {
    s = await study(blob, crop); if (gone) return closed;
    const canvas = h('canvas', { class: 'dv-canvas', role: 'img', 'aria-label': 'Your photo with the changes' }); gl = createRenderer(canvas);
    gl.setPicture(s.small, guideFor(s.prep, null, placeFor(edit, s.facts)), ...size()); stage.replaceChildren(canvas, ring, sun, tag, status); ro.observe(stage); layout(); drawPanel(); paint(); done.disabled = false;
  } catch (e) { d.close(); await closed; throw e; }
  (async () => { if (!edit.subject) say('Finding your subject'); const had = !!edit.subject, [point, ...also] = had ? [edit.subject, ...(edit.also || [])] : await guess(); if (gone || turn) return; await aim(point, { show: !had, also }); })();
  return closed;
}
