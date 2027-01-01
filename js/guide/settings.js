// Preferences, storage, help and credits.
import { h, icon, go, toast, confirmSheet, isDesktop } from '../ui.js';
import { settings, setSetting, resetSettings } from '../settings.js';
import { storageInfo, wipeAll, listPhotos } from '../store.js';
import { needsSaving, backupSheet } from '../photos/shared.js';
import { refs } from '../data/refs.js';
import { back, segment, bytes, forget, isIPhone, installed, shootHome, homeScreenSteps } from './common.js';
export const VERSION = '1.0';

const toggle = (key, name, line, after) => h('label', { class: 'switch' }, h('span', {}, h('strong', {}, name), line ? h('span', { class: 'quiet small' }, line) : null),
  h('input', { type: 'checkbox', role: 'switch', checked: !!settings()[key], onchange: e => { setSetting(key, e.target.checked); after?.(e.target.checked); } }));
const part = (title, ...kids) => h('section', { class: 'gd-set' }, h('h2', {}, title), ...kids);
const more = (title, ...kids) => h('details', {}, h('summary', {}, h('span', {}, title), icon('chevron-down')), h('div', { class: 'stack tight' }, ...kids));
const steps = list => h('ol', { class: 'gd-steps' }, list.map(t => h('li', {}, t)));
const safeURL = u => { try { return /^https?:$/.test(new URL(u).protocol) ? u : null; } catch { return null; } };

export async function render(root) {
  const [credits, info, photos] = await Promise.all([refs(), storageInfo(), listPhotos().catch(() => [])]);
  const unsaved = photos.filter(needsSaving).length;
  const iphone = more('Camera access on iPhone',
    h('p', {}, 'If the camera stays black or you tapped Don\'t Allow:'),
    steps(['In Safari, open Lineup and tap the page menu button in the address bar.', 'Open the settings for this website and set Camera to Allow.', 'Reload the page.']),
    h('p', {}, 'If that isn\'t there, open the Settings app, find Safari, then Camera, and choose Ask or Allow.'),
    h('p', { class: 'quiet' }, 'iPhone may ask again each time you open Lineup. With Camera set to Allow for this website, Safari stops asking. Motion, for the level, is asked each time.'));
  const light = more('Focus and brightness', h('p', {}, 'Tap your subject to put a box on it. The box says "Sharp" when the phone has focused. Lineup sets the brightness for your subject by itself, a little darker than the phone would. Each kind of picture has its own light: a night stays dark, and a dim view gets a little brighter. To change it, put your finger on the box and slide up for brighter or down for darker, or use the Brightness button at the top. Tap again to undo a slide.'),
    h('p', {}, 'Safari doesn\'t let a web page set the iPhone\'s focus or exposure. The phone focuses by itself, and Lineup applies your brightness to the full-size photo right after the shot. The original is kept. If the sky or a lamp is already plain white, it can\'t be brought back, so take those with the phone\'s own Camera and import them.'));
  const android = more('Camera access on Android',
    steps(['In Chrome, open Lineup and tap the icon to the left of the address.', 'Tap Permissions, then turn Camera on.', 'Reload the page.']),
    h('p', {}, 'If Camera is missing, open your phone\'s Settings, then Apps, Chrome, Permissions, and allow Camera.'));
  const people = Object.values(credits).filter(r => r?.author || r?.title);
  root.append(h('div', { class: 'page gd-settings' },
    h('header', { class: 'page-head' }, back(settings().goal === 'posts' || isDesktop() ? '#/create' : shootHome(), 'Back'), h('h1', {}, 'Settings')),
    isDesktop() ? null : part('When Lineup opens', segment('When Lineup opens', 'goal', [['mine', 'Show the camera'], ['posts', 'Show my posts']], settings().goal === 'posts' ? 'posts' : 'mine', v => setSetting('goal', v))),
    part('Coaching',
      toggle('coachLive', 'While you frame', 'Arrows and signs on the picture show where to move.'),
      toggle('coachWords', 'Written instructions', 'Shows each arrow or sign as a sentence too.'),
      toggle('coachAfter', 'After the shot', 'What went well and one thing to try next.'),
      toggle('voice', 'Speak out loud', 'Reads the camera instructions aloud. Handy when someone else holds the phone.')),
    part('Camera',
      toggle('auto', 'Auto shoot', 'Lineup zooms to fit your subject and presses the button when you hold still. Yours still works.'),
      toggle('guides', 'Show guides', 'White lines on the camera. They are never saved into your photo.'),
      toggle('level', 'Show the horizon line', 'Only for views and buildings. It turns green when the picture is straight.'),
      toggle('mirrorSelfie', 'Mirror selfies', 'Shows the selfie camera like a mirror. The saved photo is not flipped.'),
      h('div', { class: 'gd-timer' }, h('strong', { 'aria-hidden': 'true' }, 'Timer'), segment('Timer', 'timer', [[0, 'Off'], [3, '3 seconds'], [10, '10 seconds']], settings().timer, v => setSetting('timer', v)))),
    part('Your photos',
      h('p', {}, photos.length ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} in Lineup. ` : 'No photos in Lineup yet. ', info.used > 1e5 ? `${bytes(info.used)} used on this device, including the app itself.` : ''),
      h('p', {}, info.persisted ? 'Your browser has agreed to keep this storage, even when space runs low.' : 'Your browser may clear this storage if space runs low or you don\'t open Lineup for a while. Save the photos you want to keep to your phone.'),
      h('h3', {}, 'Save all photos to this device'),
      h('p', {}, unsaved ? `${unsaved === 1 ? 'One photo is' : unsaved + ' photos are'} only in Lineup. Save ${unsaved === 1 ? 'it' : 'them'} at full quality, so you still have ${unsaved === 1 ? 'it' : 'them'} if the browser clears its storage.` : photos.length ? 'Nothing is waiting. Every photo you took here has been saved or shared.' : 'Photos you take here can be saved at full quality from this screen.'),
      h('div', { class: 'row' }, unsaved ? h('button', { type: 'button', class: 'btn', onclick: async () => backupSheet(await listPhotos()) }, icon('download'), 'Save all') : h('a', { class: 'btn', href: '#/photos' }, icon('images'), 'Go to Photos'),
        h('button', { type: 'button', class: 'btn danger', onclick: wipe }, icon('trash-2'), 'Delete everything'))),
    part('Help', light, ...(isIPhone() ? [iphone, android] : /Android/.test(navigator.userAgent) ? [android, iphone] : [iphone, android]),
      more('Privacy', h('p', {}, 'Your photos and layouts stay in this browser on this device. Lineup has no account, no ads and no tracking, and it never sends your photos anywhere.'),
        h('p', {}, 'Face and object spotting runs on the phone itself. It finds where a face is, not whose it is.'),
        h('p', {}, 'Photos leave Lineup only when you save or share them.')),
      isIPhone() && !installed() ? more('Put Lineup on your Home Screen', ...homeScreenSteps()) : null),
    part('Credits',
      more('Example photos', people.length ? h('ul', { class: 'gd-credits small' }, people.map(r => h('li', {}, safeURL(r.source) ? h('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer' }, r.title || 'Untitled') : r.title || 'Untitled', r.author ? ` by ${r.author}` : '', r.license ? `, ${r.license}` : ''))) : h('p', {}, 'The example photos are not on this device yet. Drawings are shown in their place.')),
      more('Software', h('ul', { class: 'gd-credits small' }, h('li', {}, 'Icons: Lucide, ISC licence'), h('li', {}, 'Typeface: Archivo, SIL Open Font License 1.1'), h('li', {}, 'Face and object spotting: MediaPipe, Apache License 2.0'))),
      h('p', { class: 'quiet small' }, `Lineup ${VERSION}`))));

  async function wipe() {
    const yes = await confirmSheet({ title: 'Delete everything?', body: 'This removes every photo and layout in Lineup from this device, and puts the settings back to the start. It can\'t be undone. Photos you already saved to your phone are not affected.', yes: 'Delete everything', danger: true });
    if (!yes) return;
    try { await wipeAll(); } catch { toast('Nothing was deleted. Close other Lineup tabs and try again.'); return; }
    resetSettings(); forget(); go('#/'); toast('Everything in Lineup was deleted');
  }
}
