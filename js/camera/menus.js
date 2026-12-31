// The three things that open on top of the camera: what kind of picture, how to, and the rest of the app.
import { h, icon, sheet } from '../ui.js';
import { ANY, STYLES, styleById } from '../data/styles.js';
import { MOMENTS } from '../data/moments.js';
import { isIPhone, installed, homeScreenSheet } from '../guide/common.js';
import { legend } from './signs-view.js';

const FIRST = ['selfie', 'portrait', 'group', 'food', 'drinks', 'landscape', 'landmark', 'pet'];
const NAMES = { landscape: 'View', landmark: 'Me and a view' };
/** The name on the tile is also the name on the button at the top. */
export const kindName = s => NAMES[s.id] || s.name;
const photo = id => new URL(`../../assets/ref/${id}.jpg`, import.meta.url).href;
const dark = s => { s.el.classList.add('cam-sheet'); return s; };
const tile = (name, pic, props) => h('li', {}, h(props.href ? 'a' : 'button', { class: 'cam-kind-tile', ...(props.href ? {} : { type: 'button' }), ...props }, pic, h('span', {}, name)));
export const pic = id => h('img', { src: photo(id), alt: '', loading: 'lazy', decoding: 'async' });

/** pick(id): called from the tap itself, so the phone may ask for its sensors. first: the very first time, so only this one question. */
export function kindSheet(now, pick, first = false) {
  const one = s => tile(kindName(s), s.any ? h('i', { class: 'cam-any' }, icon('camera')) : pic(s.ref), { 'aria-pressed': String(s.id === now), onclick: () => { d.close(); pick(s.id); } });
  const rest = h('ul', { class: 'cam-kinds' }), more = h('details', { class: 'gd-fold' }, h('summary', {}, h('span', {}, 'More kinds'), icon('chevron-down')), rest);
  more.addEventListener('toggle', () => { if (more.open && !rest.firstChild) rest.append(...STYLES.filter(s => !FIRST.includes(s.id)).map(one)); });
  const d = dark(sheet('What are you taking?', first ? h('p', {}, 'Choose one, so Lineup knows how to help. Not sure? Auto detect works it out from what it sees.') : null, h('ul', { class: 'cam-kinds' }, [ANY, ...FIRST.map(styleById)].map(one)), more,
    ...first ? [] : [h('h3', {}, 'A few photos for one post'), h('ul', { class: 'cam-sets' }, MOMENTS.map(m => tile(m.name, pic(m.cover), { href: '#/moment/' + m.id }))),
    h('a', { class: 'cam-row', href: '#/camera/portrait?mode=handoff' }, icon('users'), h('span', {}, 'Someone else takes it of me'), icon('chevron-right'))]));
  return d;
}
export function howSheet(style) {
  return dark(sheet(style.any ? 'How to use the camera' : `How to take ${/^(Food|Drinks|Cooking|Street|Buildings|Dinner|Close-up nature|Negative space)/.test(style.name) ? '' : /^(The|Me)/.test(style.name) ? '' : 'a '}${style.name.toLowerCase()}`.replace('take cooking', 'photograph cooking'),
    style.any ? null : h('ol', { class: 'cam-ol' }, style.steps.slice(0, 5).map(s => h('li', {}, s))),
    style.any ? h('p', {}, 'Point the phone at something. The top of the screen shows what Lineup thinks it is. If that is wrong, tap it and choose.') : null,
    h('details', { class: 'gd-fold', open: !!style.any }, h('summary', {}, h('span', {}, 'What the signs mean'), icon('chevron-down')), h('div', {}, legend(),
      h('p', {}, 'Auto shoot zooms to fit your subject and takes the photo when you hold still. Pick a zoom yourself and it keeps yours. The big button always works too.'), h('p', {}, 'Tap the picture to focus there. Slide up or down after that for brighter or darker.'))),
    h('a', { class: 'cam-row', href: style.any ? '#/learn' : '#/shot/' + style.id }, icon('book-open'), h('span', {}, style.any ? 'Learn about good photos' : 'Examples, mistakes and light'), icon('chevron-right'))));
}
export function menuSheet() {
  const row = (ic, name, props) => h('li', {}, h(props.href ? 'a' : 'button', { class: 'cam-row', ...(props.href ? {} : { type: 'button' }), ...props }, icon(ic), h('span', {}, name), icon('chevron-right')));
  const d = dark(sheet('Lineup', h('ul', { class: 'cam-rows' }, row('images', 'Photos', { href: '#/photos' }), row('layout-grid', 'Make a post', { href: '#/create' }), row('book-open', 'Learn', { href: '#/learn' }), row('settings', 'Settings', { href: '#/settings' }),
    isIPhone() && !installed() ? row('smartphone', 'Put Lineup on your Home Screen', { onclick: () => { d.close(); dark(homeScreenSheet()); } }) : null)));
  return d;
}
