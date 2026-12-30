// First run: what Lineup does, what you want, and one tip for iPhone.
import { h, icon, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { load, isIPhone, installed } from './common.js';

export async function render(root) {
  document.body.classList.add('immersive');
  const desk = isDesktop(), prints = [];
  const page = h('div', { class: 'gd-welcome' }); root.append(page);
  const clear = () => prints.splice(0).forEach(p => p.stop());
  const home = () => desk || settings().goal === 'posts' ? '#/create' : '#/shoot';
  const finish = to => { setSetting('welcomed', true); go(to); };
  const skip = () => h('button', { type: 'button', class: 'btn plain', onclick: () => finish(home()) }, 'Skip');
  const show = (...kids) => { clear(); page.replaceChildren(...kids); scrollTo(0, 0); const t = page.querySelector('h1'); t.tabIndex = -1; t.focus({ preventScroll: true }); };

  async function intro() {
    const p = await load('landmark', { guide: 'thirds', whole: true, animate: true, eager: true, circle: true });
    show(
      h('div', { class: 'gd-w-photo' }, p.el),
      h('div', { class: 'gd-w-text stack' },
        h('h1', {}, desk ? 'Lay out your photos, and learn to take better ones' : 'Better photos, just follow the arrows'),
        h('p', {}, desk ? 'Arrange photos into posts and slides here. On your phone, Lineup also shows you where to move while you take a photo.' : 'Say what you are up to. Lineup picks the shots, shows you where to move, and turns them into a post.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary gd-grow', onclick: () => desk ? ask() : isIPhone() && !installed() ? tip('#/shoot') : finish('#/shoot') }, 'Get started'), skip())));
    prints.push(p);
  }
  async function ask() {
    let list = [['mine', 'Take better photos', 'Learn with the camera in your hand.', 'landscape', 'thirds'], ['ofme', 'Get good photos of me', 'Set it up, then hand your phone to someone.', 'portrait', 'portrait'], ['posts', 'Make Instagram posts', 'Arrange photos you already have.', 'food', null]];
    if (desk) list = [list[2], list[0], list[1]];
    const pr = await Promise.all(list.map(([, , , ref, guide]) => load(ref, { guide, animate: true, eager: true })));
    show(h('div', { class: 'gd-w-ask stack' },
      h('h1', {}, 'What do you want to do first?'),
      h('div', { class: 'gd-choices' }, list.map(([goal, name, line], i) => h('button', { type: 'button', class: 'gd-choice', onclick: () => {
        setSetting('goal', goal);
        const to = goal === 'posts' ? '#/create' : '#/shoot';
        isIPhone() && !installed() ? tip(to) : finish(to);
      } }, pr[i].el, h('span', {}, h('strong', {}, name), h('span', { class: 'quiet' }, line)), icon('chevron-right')))),
      h('p', { class: 'quiet small' }, 'You can change this later. Everything stays available.'),
      h('p', { class: 'small' }, 'Your photos stay on this device. Lineup has no account and never uploads them.'),
      h('div', {}, skip())));
    prints.push(...pr);
  }
  function tip(to) {
    show(h('div', { class: 'gd-w-ask stack' },
      h('h1', {}, 'Keep Lineup on your Home Screen'),
      h('p', {}, 'It opens full screen, so there is more room for the camera.'),
      h('ol', { class: 'gd-steps' }, ['Tap the Share button in Safari. You may need to tap the three dots first.', 'Choose Add to Home Screen.', 'Open Lineup from its new icon.'].map(t => h('li', {}, t))),
      h('p', { class: 'quiet' }, 'iPhone may ask for camera access each time you open the Home Screen version. That is normal. Tap Allow.'),
      h('p', { class: 'quiet' }, 'The Home Screen version keeps its own photos, so add it before you start taking pictures.'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => finish(to) }, 'Continue')));
  }
  await intro();
  return clear;
}
