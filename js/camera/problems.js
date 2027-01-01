// What to say and do when the camera can't be used. Every screen leads somewhere useful.
import { h, icon, iconBtn, sheet, toast, pickImages, go } from '../ui.js';
import { addPhoto, isQuotaError } from '../store.js';

export function importButton(styleId, { label = 'Import a photo instead', cls = 'btn' } = {}) {
  return h('button', { type: 'button', class: cls, onclick: () => importPhotos(styleId) }, icon('image-plus'), label);
}
async function importPhotos(styleId) {
  const files = await pickImages(); if (!files.length) return;
  toast(files.length > 1 ? 'Adding your photos' : 'Adding your photo');
  let last, n = 0;
  for (const f of files) {
    try { last = await addPhoto(f, { source: 'import', styleId }); n++; }
    catch (e) { console.error(e); toast(isQuotaError(e) ? 'There is no space left for more photos in Lineup. The originals are still on your phone.' : `${f.name || 'One photo'} couldn't be opened. Try a JPEG copy.`, { ms: 6000 }); if (isQuotaError(e)) break; }
  }
  if (n) go(n === 1 ? `#/photo/${last.id}?fresh=1` : '#/photos');
}
export function cameraAppButton(styleId, cls = 'btn') {
  return h('button', { type: 'button', class: cls, onclick: () => sheet('Use the camera app',
    h('p', {}, 'Your phone\'s own camera app gives the best quality, with Night mode and full processing.'),
    h('ol', { class: 'cam-ol' }, h('li', {}, 'Go to your Home Screen and open Camera.'), h('li', {}, 'Take the photo there.'), h('li', {}, 'Come back to Lineup and import it for feedback and layouts.')),
    importButton(styleId, { label: 'Import a photo', cls: 'btn primary wide' })) }, icon('smartphone'), 'Use the camera app');
}
const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inApp = () => /Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|Twitter|LinkedInApp|Pinterest|; wv\)/i.test(navigator.userAgent);

export function explain(e) {
  if (!window.isSecureContext) return { title: 'The camera needs a secure address', text: 'Open Lineup with an address that starts with https, then try again.' };
  if (inApp() || !navigator.mediaDevices?.getUserMedia) return iPhone()
    ? { title: 'Open Lineup in Safari', text: 'This page is open inside another app, which may block the camera. Tap the menu or share button and choose Open in Safari.' }
    : { title: 'Open Lineup in your browser', text: 'This page is open somewhere that may block the camera. Use the menu to open it in Chrome or Safari.' };
  switch (e?.name) {
    case 'NotAllowedError': case 'SecurityError': return iPhone()
      ? { title: 'Lineup needs the camera', text: 'Tap Try again, then Allow. If your phone doesn\'t ask, tap the page menu in the address bar, choose the website settings and set Camera to Allow. You can also go to Settings > Apps > Safari > Camera.' }
      : { title: 'Allow the camera', text: 'Tap the icon beside the web address, set Camera to Allow, then try again.' };
    case 'NotFoundError': case 'OverconstrainedError': return { title: 'No camera found', text: 'Connect a camera and try again, or import photos you already have.' };
    case 'NotReadableError': case 'AbortError': return { title: 'The camera is busy', text: 'Another app or tab may be using it. Close that one, then try again.' };
    default: return { title: 'The camera didn\'t open', text: 'Try again. If it still won\'t open, close this tab and open Lineup once more.' };
  }
}
export function problemScreen(e, styleId, retry) {
  const { title, text } = explain(e);
  if (e?.name === 'NotAllowedError' && iPhone()) retry = () => location.reload();   // Safari remembers a no until the page is opened again
  return h('div', { class: 'cam-panel' }, h('div', { class: 'cam-panel-top' }, iconBtn('x', 'Close', () => go('#/photos'))), h('h1', {}, title), h('p', {}, text),
    h('div', { class: 'stack tight' }, h('button', { type: 'button', class: 'btn primary wide', onclick: retry }, icon('camera'), 'Try again'), importButton(styleId, { cls: 'btn wide' }), cameraAppButton(styleId, 'btn wide')),
    h('p', { class: 'small quiet' }, 'For the best quality, take photos in your camera app and import them here afterwards.'));
}
