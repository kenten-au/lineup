// One idea: see it, do it, try it.
import { h, icon, go } from '../ui.js';
import { PRINCIPLES, principleById } from '../data/principles.js';
import { styleById } from '../data/styles.js';
import { load, LOOK, learned, setLearned, segment, back } from './common.js';

// Where the same drawing is used for a different idea, say what to look at here.
const HERE = {
  level: 'Compare the horizon with the lines across. It runs parallel to them.', 'negative-space': 'Look at how many of the boxes are nearly empty.',
  light: 'Look at which side of the subject is brightest. That is where the light comes from.', 'fill-frame': 'Look at how little is left around the subject.',
  silhouette: 'Look at the dark shape against the bright background, close to a line.', foreground: 'Look at the bottom band first. That is the part closest to the camera.',
};
export async function render(root, { id }) {
  const p = principleById(id);
  if (!p) return go('#/learn');
  const i = PRINCIPLES.indexOf(p), next = PRINCIPLES[(i + 1) % PRINCIPLES.length];
  const photo = await load(p.ref, { guide: p.overlay, whole: true, animate: true, eager: true, circle: true });
  const styles = p.styles.map(styleById).filter(Boolean), used = await Promise.all(styles.map(s => load(s.ref)));
  const look = h('p', { class: 'gd-look', 'aria-live': 'polite' }, HERE[id] || LOOK[p.overlay]);
  const doneText = h('span', {}), done = h('button', { type: 'button', class: 'btn', onclick: () => { setLearned(id, !learned().has(id)); mark(); } }, icon('check'), doneText);
  const mark = () => { const on = learned().has(id); done.setAttribute('aria-pressed', String(on)); doneText.textContent = on ? 'Tried' : 'I tried this'; };
  mark();
  root.append(h('div', { class: 'page gd-shot' },
    h('header', { class: 'page-head' }, back('#/learn', 'Back to all ideas'), h('h1', {}, p.name)),
    h('div', { class: 'gd-cols' },
      h('div', { class: 'gd-stage' }, h('div', { class: 'gd-hero' }, photo.el),
        segment('Guide on the photo', 'guide', [[1, 'With the guide'], [0, 'Photo only']], 1, v => { photo.show(v ? p.overlay : null); look.textContent = v ? HERE[id] || LOOK[p.overlay] : 'Can you still see where the guide was?'; }),
        look, photo.ref.author ? h('p', { class: 'quiet small gd-credit' }, `Photo: ${photo.ref.author}`) : null),
      h('div', { class: 'gd-body' },
        h('p', { class: 'gd-line' }, p.line),
        h('section', {}, h('h2', {}, 'How to do it'), h('p', {}, p.how)),
        h('section', { class: 'gd-try' }, h('h2', {}, 'Try it'), h('p', {}, p.try), done),
        h('section', {}, h('h2', {}, 'Does it really work?'), h('p', {}, p.honest)),
        h('section', {}, h('h2', {}, 'Shots that use it'), h('ul', { class: 'gd-three' }, styles.map((s, k) => h('li', {}, h('a', { class: 'gd-pick', href: '#/shot/' + s.id }, used[k].el, h('strong', {}, s.name)))))),
        h('ul', { class: 'gd-links' }, h('li', {}, h('a', { href: '#/learn/' + next.id }, h('span', {}, h('span', { class: 'quiet small' }, 'Next idea'), h('strong', {}, next.name)), icon('chevron-right'))))))));
  return () => { photo.stop(); used.forEach(u => u.stop()); };
}
