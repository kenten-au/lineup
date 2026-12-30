// Pick what you are photographing. The photos come first.
import { h, icon, iconBtn, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { GROUPS, STYLES, styleById, photoFor, styleFor } from '../data/styles.js';
import { load, segment, lastShot, cameraURL, OVERLAYS } from './common.js';

export async function render(root) {
  const prints = [];
  const list = h('div', { class: 'gd-groups' }), open = h('a', { class: 'btn primary' }, icon('camera'), 'Open the camera');
  const ofme = () => settings().goal === 'ofme';
  root.append(h('div', { class: 'page gd-shoot' },
    h('header', { class: 'page-head' }, h('h1', {}, 'Shoot'), iconBtn('settings', 'Settings', () => go('#/settings'))),
    segment('Who is taking the photo?', 'who', [['mine', 'I\'m taking it'], ['ofme', 'Someone\'s taking it of me']], ofme() ? 'ofme' : 'mine', v => { setSetting('goal', v); draw(); }),
    list,
    h('div', { class: 'gd-dock' }, open)));
  let run = 0;
  async function draw() {
    const id = ++run, shown = styleFor(settings().goal), last = lastShot();
    const lastStyle = last && shown.includes(styleById(last.id)) ? styleById(last.id) : null;
    open.href = lastStyle ? cameraURL(lastStyle.id, last) : cameraURL(shown[0].id);
    const made = new Map(await Promise.all(shown.map(async (s, i) => [s.id, await load(s.ref, { eager: i < 4 })])));
    const again = lastStyle && await load(photoFor(lastStyle, last.overlay), { guide: last.overlay, flip: last.flip, eager: true });
    if (id !== run) { made.forEach(p => p.stop()); again?.stop(); return; }
    prints.splice(0).forEach(p => p.stop()); prints.push(...made.values()); if (again) prints.push(again);
    const card = s => h('li', {}, h('a', { class: 'gd-pick', href: '#/shot/' + s.id }, made.get(s.id).el, h('strong', {}, s.name), h('span', { class: 'quiet small' }, s.blurb)));
    const groups = GROUPS.map(g => [g, shown.filter(s => s.group === g.id)]).filter(([, l]) => l.length);
    list.replaceChildren(...[
      ofme() ? h('p', { class: 'gd-note' }, 'Set up the shot, then hand over your phone. Lineup tells the other person what to do.') : null,
      lastStyle ? h('a', { class: 'gd-again', href: cameraURL(lastStyle.id, last) }, again.el, h('span', {}, h('strong', {}, 'Carry on with ' + lastStyle.name.toLowerCase().replace(/^me /, 'me ')), h('span', { class: 'quiet small' }, 'Guide: ' + (OVERLAYS[last.overlay]?.short || 'none'))), icon('chevron-right')) : null,
      ...groups.map(([g, l]) => h('section', { 'aria-label': g.name }, groups.length > 1 ? h('h2', {}, g.name) : null, h('ul', { class: 'gd-grid' }, l.map(card)))),
      isDesktop() ? h('p', { class: 'quiet small' }, 'The camera is made for phones. Open Lineup on your phone to shoot with guides.') : null,
    ].filter(Boolean));
  }
  await draw();
  return () => { run++; prints.forEach(p => p.stop()); };
}
