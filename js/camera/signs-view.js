// Draws one sign at a time over the live picture. The rules are in signs.js.
import { h, icon } from '../ui.js';
const NS = 'http://www.w3.org/2000/svg';
function arc() { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '-120 -120 240 240'); s.innerHTML = '<path d="M-78 -62A100 100 0 0 1 70 -71"/><path d="M78 62A100 100 0 0 1 -70 71"/><path class="cam-tip-head" d="M90 -50L78 -88L50 -64Z"/><path class="cam-tip-head" d="M-90 50L-78 88L-50 64Z"/>'; return s; }

export function createSigns() {
  const arrow = h('div', { class: 'cam-arrow' }, h('i')), ring = h('i', { class: 'cam-ring' }), size = h('div', { class: 'cam-size' }, h('i'), h('i'), h('i'), h('i')), turn = h('div', { class: 'cam-turn' }, arc()), phone = h('div', { class: 'cam-phone' }, h('i'));
  const word = h('p', { class: 'cam-word' }), tick = h('div', { class: 'cam-tick' }, icon('check')), edge = h('i', { class: 'cam-edge' });
  const el = h('div', { class: 'cam-signs', 'aria-hidden': 'true' }, edge, size, turn, phone, ring, arrow, tick, word);
  let type = '', angle = 0, said = '';
  const label = (ic, text) => { const key = text ? ic + text : ''; if (key === said) return; said = key; word.replaceChildren(...(text ? [ic ? icon(ic) : '', h('span', {}, text)] : [])); };
  return {
    el,
    /** s: from signFor. mirrored: the picture on screen is flipped. words: false when the sentence is on screen anyway. */
    draw(s, { mirrored = false, words = true } = {}) {
      const next = s?.type || '', fresh = next !== type; if (fresh) { type = next; el.dataset.sign = next; }
      label(s?.icon, words ? s?.word : '');
      if (next === 'arrow') {
        const w = el.clientWidth, ht = el.clientHeight, dx = s.x * w, dy = s.y * ht, far = Math.hypot(dx, dy);
        // Close enough: keep pointing the way it was, so it never spins on the last bit.
        if (far > 1) { const to = Math.atan2(dy, dx) * 180 / Math.PI, turnBy = ((to - angle) % 360 + 540) % 360 - 180; angle += turnBy; }
        arrow.classList.toggle('cam-jump', fresh); arrow.style.setProperty('--turn', angle + 'deg'); arrow.style.setProperty('--len', Math.round(Math.min(w * .3, 22 + far * .9)) + 'px');
      } else if (next === 'size') {
        const b = s.box || { x: .25, y: .25, w: .5, h: .5 }, x0 = Math.max(.05, mirrored ? 1 - b.x - b.w : b.x), y0 = Math.max(.05, b.y), x1 = Math.min(.95, mirrored ? 1 - b.x : b.x + b.w), y1 = Math.min(.95, b.y + b.h);
        size.classList.toggle('cam-jump', fresh); Object.assign(size.style, { left: x0 * 100 + '%', top: y0 * 100 + '%', width: Math.max(.1, x1 - x0) * 100 + '%', height: Math.max(.1, y1 - y0) * 100 + '%' }); size.style.setProperty('--to', s.scale.toFixed(2)); size.classList.toggle('cam-shrink', s.scale < 1);
      } else if (next === 'turn') turn.classList.toggle('cam-ccw', !s.cw);
      else if (next === 'tilt') { phone.style.setProperty('--from', Math.round(s.from) + 'deg'); phone.style.setProperty('--upto', s.to + 'deg'); }
    },
  };
}
/** The three signs worth knowing before the first photo. */
export const legend = () => h('ul', { class: 'cam-legend', 'aria-label': 'Signs on the picture' },
  h('li', {}, icon('move'), h('span', {}, 'Arrow: move the phone that way')), h('li', {}, icon('footprints'), h('span', {}, 'Shoes: step closer or back')), h('li', {}, icon('check'), h('span', {}, 'Yellow edge: shoot')));
