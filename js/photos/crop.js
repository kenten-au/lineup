// Crop, straighten and rotate. Works on a small preview, then renders once from the original at full size.
import { h, icon, iconBtn, toast, confirmSheet } from '../ui.js';
import { withImage, makeCanvas, context, toBlob, scaled } from '../images.js';
import { FULL, inside, toward, shrink, fitRatio, quarter } from './geometry.js';
const BIG = 16777216; // The most pixels iPhone reliably allows on one canvas
const ASK = 5e7;      // Full size is always tried first. Only photos far above an iPhone's usual 24 megapixels ask before they start
const RATIOS = [['Free', 0], ['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['9:16', 9 / 16]];
export const EMPTY = { ...FULL, angle: 0, rot: 0 };

export function paint(g, img, w0, h0, r, cw, ch) {
  // The crop sits still. The photo is turned about its own centre behind it.
  const turned = r.rot % 2, W = turned ? h0 : w0, H = turned ? w0 : h0, k = cw / (r.w * W);
  g.save(); g.imageSmoothingQuality = 'high';
  g.scale(k, ch / (r.h * H)); g.translate((.5 - r.x) * W, (.5 - r.y) * H); g.rotate((r.angle || 0) * Math.PI / 180 + r.rot * Math.PI / 2);
  g.drawImage(img, -w0 / 2, -h0 / 2, w0, h0); g.restore();
}
/** Small canvas showing what a crop would look like. */
export async function cropPreview(blob, recipe, side = 700) {
  const c = await scaled(blob, 1200), r = { ...EMPTY, ...recipe }, W = r.rot % 2 ? c.height : c.width, H = r.rot % 2 ? c.width : c.height;
  const k = Math.min(1, side / Math.max(r.w * W, r.h * H)), out = makeCanvas(Math.max(1, r.w * W * k), Math.max(1, r.h * H * k));
  paint(context(out), c, c.width, c.height, r, out.width, out.height); return out;
}
/** Render from the original, once, with the crop and (when given) light and color. Returns {blob, reduced} or null when the person backs out. */
export async function renderCrop(blob, recipe, develop = null) {
  const r = { ...EMPTY, ...recipe };
  return withImage(blob, async img => {
    const w0 = img.naturalWidth, h0 = img.naturalHeight, W = r.rot % 2 ? h0 : w0, H = r.rot % 2 ? w0 : h0;
    const w = Math.max(1, Math.round(r.w * W)), hh = Math.max(1, Math.round(r.h * H));
    if (w * hh > ASK && !await confirmSheet({ title: 'This is a very large photo', body: `The result has ${Math.round(w * hh / 1e6)} megapixels. Lineup tries full size first. If this device runs out of memory, it makes a 16 megapixel version instead. The original stays as it is.`, yes: 'Continue' })) return null;
    const make = async k => {
      const c = makeCanvas(Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(hh * k))), g = context(c);
      try {
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // see-through pictures would turn black as a JPEG
        if (develop) await develop(g, (part, ww, hh2) => paint(part, img, w0, h0, r, ww, hh2), c.width, c.height);
        else paint(g, img, w0, h0, r, c.width, c.height);
        // Over its limit, Safari hands back an empty canvas without an error.
        if (g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0) throw new Error('Empty canvas');
        return await toBlob(c, 'image/jpeg', .95);
      } finally { c.width = c.height = 0; }
    };
    try { return { blob: await make(1), reduced: false }; }
    catch (e) { if (w * hh <= BIG) throw new Error('This device ran out of memory. Close other tabs and try again.'); return { blob: await make(Math.sqrt(BIG / (w * hh)) * .999), reduced: true }; }
  });
}

/** Opens the crop screen. Resolves to {blob, recipe, reduced}, or null when cancelled. */
export async function openCrop(blob, start, make = renderCrop) {
  const src = await scaled(blob, 1600);
  return new Promise(resolve => {
    let r = { ...EMPTY, ...start }, ratio = 0, result = null, wanted = { x: r.x, y: r.y, w: r.w, h: r.h }, fit = { l: 0, t: 0, w: 1, h: 1 };
    const W = () => r.rot % 2 ? src.height : src.width, H = () => r.rot % 2 ? src.width : src.height;
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    const handle = pos => h('span', { class: 'ph-handle ' + pos, dataset: { pos } });
    const frame = h('div', { class: 'ph-frame', tabindex: '0', role: 'group', 'aria-label': 'Crop area. Arrow keys move it, Shift and arrow keys resize it.' }, ['nw', 'ne', 'sw', 'se'].map(handle));
    const stage = h('div', { class: 'ph-crop-stage' }, canvas, frame);
    const slider = h('input', { type: 'range', min: -15, max: 15, step: .1, value: r.angle, 'aria-label': 'Straighten, in degrees' });
    const read = h('output', { class: 'ph-deg' });
    const chips = RATIOS.map(([name, v]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!v), onclick: () => { ratio = v; chips.forEach((c, i) => c.setAttribute('aria-pressed', String(RATIOS[i][1] === v))); if (v) { wanted = fitRatio(v, W(), H()); settle(); } } }, name));
    const done = h('button', { type: 'button', class: 'btn primary', onclick: finish }, 'Use this crop');
    const d = h('dialog', { class: 'ph-crop', 'aria-label': 'Crop and straighten' },
      h('div', { class: 'ph-crop-in' },
        h('div', { class: 'ph-crop-head' }, iconBtn('x', 'Close without changing', () => d.close()), h('h2', {}, 'Crop'), done),
        stage,
        h('div', { class: 'ph-crop-tools' },
          h('div', { class: 'ph-straight' }, h('span', {}, 'Straighten'), slider, read),
          h('div', { class: 'ph-ratios', role: 'group', 'aria-label': 'Shape' }, chips),
          h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn plain', onclick: rotate }, icon('rotate-cw'), 'Rotate'), h('button', { type: 'button', class: 'btn plain', onclick: reset }, icon('undo-2'), 'Start over')))));

    function draw() {
      const box = stage.getBoundingClientRect(), pad = 14, k = Math.min((box.width - pad * 2) / W(), (box.height - pad * 2) / H()), dpr = Math.min(devicePixelRatio || 1, 2);
      if (k <= 0) return;
      fit = { w: W() * k, h: H() * k }; fit.l = (box.width - fit.w) / 2; fit.t = (box.height - fit.h) / 2;
      const cw = Math.round(box.width * dpr), ch = Math.round(box.height * dpr); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const g = context(canvas); g.clearRect(0, 0, cw, ch);
      paint(g, src, src.width, src.height, { ...r, x: -fit.l / fit.w, y: -fit.t / fit.h, w: box.width / fit.w, h: box.height / fit.h }, cw, ch);
      Object.assign(frame.style, { left: fit.l + r.x * fit.w + 'px', top: fit.t + r.y * fit.h + 'px', width: r.w * fit.w + 'px', height: r.h * fit.h + 'px' });
      read.textContent = `${r.angle > 0 ? '+' : ''}${r.angle.toFixed(1)}°`; slider.setAttribute('aria-valuetext', `${r.angle.toFixed(1)} degrees`);
    }
    const settle = () => { Object.assign(r, shrink(wanted, r.angle, W(), H())); draw(); };
    const keep = b => { Object.assign(r, b); wanted = { x: r.x, y: r.y, w: r.w, h: r.h }; draw(); };
    function rotate() { r.rot = (r.rot + 1) % 4; wanted = ratio ? fitRatio(ratio, W(), H()) : quarter(wanted); settle(); }
    function reset() { r = { ...EMPTY }; slider.value = 0; ratio = 0; chips.forEach((c, i) => c.setAttribute('aria-pressed', String(!i))); wanted = { ...FULL }; settle(); }
    function resize(pos, from, dx, dy) {
      const min = .08, east = pos.includes('e'), south = pos.includes('s');
      let w = Math.max(min, from.w + (east ? dx : -dx)), hh = Math.max(min, from.h + (south ? dy : -dy));
      if (ratio) { const f = ratio * H() / W(); w = Math.max(w, hh * f, min); hh = w / f; }
      const to = { x: east ? from.x : from.x + from.w - w, y: south ? from.y : from.y + from.h - hh, w, h: hh };
      keep(toward(from, to, r.angle, W(), H()));
    }
    function move(from, dx, dy) {
      const a = toward(from, { ...from, x: from.x + dx }, r.angle, W(), H());
      keep(toward(a, { ...a, y: a.y + dy }, r.angle, W(), H()));
    }
    slider.addEventListener('input', () => { r.angle = Math.abs(+slider.value) < .25 ? 0 : +slider.value; settle(); });
    frame.addEventListener('pointerdown', e => {
      if (e.button) return; e.preventDefault(); frame.focus({ preventScroll: true });
      const pos = e.target.dataset.pos, from = { x: r.x, y: r.y, w: r.w, h: r.h }, x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
      frame.setPointerCapture(id); frame.classList.add('busy-drag');
      const mv = ev => { if (ev.pointerId !== id) return; const dx = (ev.clientX - x0) / fit.w, dy = (ev.clientY - y0) / fit.h; pos ? resize(pos, from, dx, dy) : move(from, dx, dy); };
      const up = ev => { if (ev.pointerId !== id) return; frame.classList.remove('busy-drag'); frame.removeEventListener('pointermove', mv); frame.removeEventListener('pointerup', up); frame.removeEventListener('pointercancel', up); };
      frame.addEventListener('pointermove', mv); frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
    });
    frame.addEventListener('keydown', e => {
      const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return;
      e.preventDefault(); const from = { x: r.x, y: r.y, w: r.w, h: r.h };
      e.shiftKey ? resize('se', from, v[0] * .02, v[1] * .02 || (ratio ? v[0] * .02 : 0)) : move(from, v[0] * .01, v[1] * .01);
    });
    async function finish() {
      const recipe = { x: r.x, y: r.y, w: r.w, h: r.h, angle: r.angle, rot: r.rot };
      if (!recipe.rot && !recipe.angle && recipe.w > .9995 && recipe.h > .9995) { result = { unchanged: true }; return d.close(); }
      done.disabled = true; done.replaceChildren(h('span', { class: 'busy' }), 'Making it');
      try { const out = await make(blob, recipe); if (out) { result = { ...out, recipe }; return d.close(); } }
      catch (e) { toast(e.message); }
      done.disabled = false; done.replaceChildren('Use this crop');
    }
    const ro = new ResizeObserver(draw), leave = () => d.open && d.close();
    addEventListener('hashchange', leave);
    d.addEventListener('close', () => { ro.disconnect(); removeEventListener('hashchange', leave); d.remove(); src.width = src.height = 0; resolve(result); });
    document.body.append(d); d.showModal(); ro.observe(stage); settle();
  });
}
