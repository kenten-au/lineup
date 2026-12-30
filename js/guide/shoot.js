// Start from what is going on, not from photo words. Everything else opens when someone looks for it.
import { h, icon, iconBtn, go, isDesktop } from '../ui.js';
import { settings, setSetting } from '../settings.js';
import { GROUPS, styleById, styleFor } from '../data/styles.js';
import { MOMENTS } from '../data/moments.js';
import { load, lastShot, cameraURL, fold } from './common.js';

export async function render(root) {
  const prints = [], page = h('div', { class: 'page gd-shoot' }); root.append(page); let run = 0;
  const say = v => { setSetting('goal', v); scrollTo(0, 0); draw(); };
  const row = (ic, name, line, props) => h('li', {}, h(props.href ? 'a' : 'button', { ...(props.href ? {} : { type: 'button' }), ...props }, icon(ic), h('span', {}, h('strong', {}, name), h('span', { class: 'quiet small' }, line)), icon('chevron-right')));
  const card = (href, p, name, line) => h('li', {}, h('a', { class: 'gd-pick', href }, p.el, h('strong', {}, name), line ? h('span', { class: 'quiet small' }, line) : null));
  /** Every kind of photo, for people who know what they want. The photos load when it is opened. */
  function allKinds() {
    const box = h('div', { class: 'gd-groups' }), d = fold('All kinds of photos', box); let done = false;
    d.addEventListener('toggle', async () => {
      if (!d.open || done) return; done = true; const id = run, list = styleFor('mine'), made = await Promise.all(list.map(s => load(s.ref)));
      if (id !== run) return made.forEach(p => p.stop()); prints.push(...made);
      box.replaceChildren(...GROUPS.map(g => h('section', { 'aria-label': g.name }, h('h2', {}, g.name), h('ul', { class: 'gd-grid' }, list.map((s, i) => s.group === g.id ? card('#/shot/' + s.id, made[i], s.name, s.blurb) : null)))));
    });
    return d;
  }
  async function draw() {
    const id = ++run, ofme = settings().goal === 'ofme', shown = ofme ? styleFor('ofme') : MOMENTS;
    const made = await Promise.all(shown.map((s, i) => load(ofme ? s.ref : s.cover, { eager: i < 6 })));
    if (id !== run) return made.forEach(p => p.stop());
    prints.splice(0).forEach(p => p.stop()); prints.push(...made);
    const last = lastShot(), lastStyle = !ofme && last && styleById(last.id);
    page.replaceChildren(...[
      h('header', { class: 'page-head' }, h('h1', {}, ofme ? 'Photos of you' : 'What are you up to?'), iconBtn('settings', 'Settings', () => go('#/settings'))),
      ofme ? h('p', { class: 'gd-note' }, 'Pick one, then hand over your phone. Lineup shows the other person what to do.') : null,
      h('ul', { class: 'gd-grid gd-moments' }, shown.map((s, i) => card(ofme ? '#/shot/' + s.id : '#/moment/' + s.id, made[i], s.name))),
      h('ul', { class: 'gd-links gd-more' },
        ofme ? row('camera', 'I\'m taking the photo', 'Back to all occasions', { onclick: () => say('mine') })
          : [row('camera', lastStyle ? 'Carry on with ' + lastStyle.name.toLowerCase() : 'Just open the camera', 'No list, one photo', { href: lastStyle ? cameraURL(lastStyle.id, last) : cameraURL('portrait') }), row('users', 'Photos of me', 'Hand your phone to someone', { onclick: () => say('ofme') })]),
      ofme ? null : allKinds(),
      isDesktop() ? h('p', { class: 'quiet small' }, 'The camera is made for phones. Open Lineup on your phone to shoot with guides.') : null].filter(Boolean));
  }
  await draw();
  return () => { run++; prints.forEach(p => p.stop()); };
}
