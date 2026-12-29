// Every idea at a glance, each drawn on a real photo.
import { h, icon, iconBtn, go } from '../ui.js';
import { PRINCIPLES } from '../data/principles.js';
import { load, learned } from './common.js';

export async function render(root) {
  const done = learned(), n = PRINCIPLES.filter(p => done.has(p.id)).length;
  const prints = await Promise.all(PRINCIPLES.map((p, i) => load(p.ref, { guide: p.overlay, eager: i < 4 })));
  root.append(h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('h1', {}, 'Learn'), iconBtn('settings', 'Settings', () => go('#/settings'))),
    h('p', { class: 'quiet gd-lead' }, 'Small ideas that make photos look better. Each has something to try.', n ? ` You have tried ${n} of ${PRINCIPLES.length}.` : ''),
    h('ul', { class: 'gd-grid' }, PRINCIPLES.map((p, i) => h('li', {}, h('a', { class: 'gd-pick', href: '#/learn/' + p.id }, prints[i].el, h('strong', {}, p.name), h('span', { class: 'quiet small' }, p.line), done.has(p.id) ? h('span', { class: 'gd-done small' }, icon('check'), 'Tried') : null))))));
  return () => prints.forEach(p => p.stop());
}
