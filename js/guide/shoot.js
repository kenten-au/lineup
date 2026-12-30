// The shot list for a computer. On a phone the camera comes first, and its menu offers the same things.
import { h, icon, iconBtn, go, isDesktop } from '../ui.js';
import { GROUPS, STYLES } from '../data/styles.js';
import { MOMENTS } from '../data/moments.js';
import { load, fold } from './common.js';

export async function render(root) {
  const prints = [], page = h('div', { class: 'page gd-shoot' }); root.append(page); let run = 0;
  const row = (ic, name, line, props) => h('li', {}, h(props.href ? 'a' : 'button', { ...(props.href ? {} : { type: 'button' }), ...props }, icon(ic), h('span', {}, h('strong', {}, name), h('span', { class: 'quiet small' }, line)), icon('chevron-right')));
  const card = (href, p, name, line) => h('li', {}, h('a', { class: 'gd-pick', href }, p.el, h('strong', {}, name), line ? h('span', { class: 'quiet small' }, line) : null));
  /** Every kind of photo, for people who know what they want. The photos load when it is opened. */
  function allKinds() {
    const box = h('div', { class: 'gd-groups' }), d = fold('All kinds of photos', box); let done = false;
    d.addEventListener('toggle', async () => {
      if (!d.open || done) return; done = true; const id = run, list = STYLES, made = await Promise.all(list.map(s => load(s.ref)));
      if (id !== run) return made.forEach(p => p.stop()); prints.push(...made);
      box.replaceChildren(...GROUPS.map(g => h('section', { 'aria-label': g.name }, h('h2', {}, g.name), h('ul', { class: 'gd-grid' }, list.map((s, i) => s.group === g.id ? card('#/shot/' + s.id, made[i], s.name, s.blurb) : null)))));
    });
    return d;
  }
  const made = await Promise.all(MOMENTS.map((s, i) => load(s.cover, { eager: i < 6 }))); prints.push(...made);
  page.append(h('header', { class: 'page-head' }, h('h1', {}, 'What are you up to?'), iconBtn('settings', 'Settings', () => go('#/settings'))),
    h('ul', { class: 'gd-grid gd-moments' }, MOMENTS.map((s, i) => card('#/moment/' + s.id, made[i], s.name))),
    h('ul', { class: 'gd-links gd-more' }, row('camera', 'Just open the camera', 'No list, one photo', { href: '#/camera' }), row('users', 'Photos of me', 'Hand your phone to someone', { href: '#/camera/portrait?mode=handoff' })),
    allKinds(), isDesktop() ? h('p', { class: 'quiet small' }, 'The camera is made for phones. Open Lineup on your phone to shoot with guides.') : '');
  return () => { run++; prints.forEach(p => p.stop()); };
}
