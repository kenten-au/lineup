// Small DOM helpers shared by every view.
import { ICONS } from './icons.js';

/** h('button', {class:'btn', onclick:fn}, 'Save') → element. Children may be nodes, strings, arrays, null. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (['value', 'checked', 'disabled', 'muted', 'srcObject', 'selected', 'multiple', 'indeterminate'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, children);
  return el;
}
function add(el, kids) {
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
}
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  s.innerHTML = ICONS[name] || '';
  return s;
}
export const iconBtn = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick, ...props }, icon(name));

/** toast('Saved'), toast('Deleted', {action:'Undo', onAction:fn, ms:6000}) */
let box;
export function toast(message, { action, onAction, ms = 3200 } = {}) {
  box ||= document.getElementById('toasts');
  // An open sheet covers everything outside it, so the message has to sit inside.
  const over = [...document.querySelectorAll('dialog[open]')].pop(), host = over || document.body;
  if (box.parentNode !== host) host.append(box);
  over?.addEventListener('close', () => document.body.append(box), { once: true });
  const el = h('div', { class: 'toast' }, h('span', {}, message));
  if (action) el.append(h('button', { type: 'button', onclick: () => { el.remove(); onAction?.(); } }, action));
  while (box.children.length > 1) box.firstChild.remove();
  box.append(el);
  setTimeout(() => el.remove(), action ? Math.max(ms, 6000) : ms);
}
/** const s = sheet('Title', content); s.close(); s.closed is a promise. */
export function sheet(title, ...content) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title, tabindex: '-1', autofocus: true });
  const close = () => d.open && d.close();
  d.append(h('div', { class: 'sheet-in' }, h('div', { class: 'sheet-head' }, h('h2', {}, title), iconBtn('x', 'Close', close)), ...content));
  d.addEventListener('click', e => { if (e.target === d) close(); });
  const closed = new Promise(r => d.addEventListener('close', () => { window.removeEventListener('hashchange', close); d.remove(); r(); }));
  window.addEventListener('hashchange', close);
  document.body.append(d);
  d.showModal();
  return { el: d, close, closed };
}
/** if (await confirmSheet({title, body, yes:'Delete photo', danger:true})) … */
export function confirmSheet({ title, body, yes, no = 'Cancel', danger = false }) {
  return new Promise(resolve => {
    let ok = false;
    const s = sheet(title, body ? h('p', {}, body) : null, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { ok = true; s.close(); } }, yes),
      h('button', { type: 'button', class: 'btn plain', onclick: () => s.close() }, no)));
    s.closed.then(() => resolve(ok));
  });
}
/** Pick image files. Must be called from a tap. Resolves to File[] (empty when cancelled). */
export function pickImages({ multiple = true, capture = false } = {}) {
  return new Promise(resolve => {
    const i = h('input', { type: 'file', accept: 'image/*', multiple, style: { display: 'none' } });
    if (capture) i.setAttribute('capture', 'environment');
    const done = files => { i.remove(); resolve(files); };
    i.addEventListener('change', () => done([...i.files]));
    i.addEventListener('cancel', () => done([]));
    document.body.append(i);
    i.click();
  });
}
export const go = hash => { location.hash = hash; };
export const isDesktop = () => matchMedia('(min-width:900px) and (pointer:fine)').matches;
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
