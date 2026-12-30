// One occasion: the few shots worth taking, each with an example. One button starts, and everything else is already chosen.
import { h, icon, go, pickImages, toast } from '../ui.js';
import { getPhoto, addPhoto, current } from '../store.js';
import { askMotion } from '../camera/motion.js';
import { settings } from '../settings.js';
import { momentById, runOf, keepRun, endRun, nextShot, shotURL, taken } from '../data/moments.js';
import { load, back, shootHome } from './common.js';

export async function render(root, { id }) {
  const m = momentById(id); if (!m) return go(shootHome());
  let run = runOf(id); const urls = [], prints = await Promise.all(m.shots.map(s => load(s.ref, { eager: true })));
  const list = h('ol', { class: 'gd-shots' }), dock = h('div', { class: 'gd-dock' });
  // Asking for the level here, from a tap, means no question later in the camera.
  const open = async i => { if (settings().level && settings().coachLive) await askMotion(); go(shotURL(m, i)); };
  async function draw() {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const recs = await Promise.all(m.shots.map((_, i) => run.photos[i] ? getPhoto(run.photos[i]) : null));
    recs.forEach((r, i) => { if (!r) delete run.photos[i]; });
    list.replaceChildren(...m.shots.map((s, i) => {
      const r = recs[i]; let pic = prints[i].el; if (r) { const u = URL.createObjectURL(current(r).thumb); urls.push(u); pic = h('div', { class: 'print gd-print' }, h('img', { src: u, alt: 'Your photo' })); }
      return h('li', {}, h('button', { type: 'button', class: 'gd-pick', onclick: () => open(i) }, pic, h('strong', {}, s.name), r ? h('span', { class: 'gd-done small' }, icon('check'), 'Taken') : null));
    }));
    const n = taken(m, run).length, next = nextShot(m, run);
    dock.replaceChildren(...(next < 0 ? [h('a', { class: 'btn primary wide', href: `#/moment/${id}/done` }, icon('sparkles'), 'Make my post')]
      : [h('button', { type: 'button', class: 'btn primary wide', onclick: () => open(next) }, icon('camera'), n ? 'Next: ' + m.shots[next].name.toLowerCase() : 'Start'), n ? h('a', { class: 'btn wide', href: `#/moment/${id}/done` }, 'Finish with ' + (n === 1 ? 'this one' : `these ${n}`)) : null].filter(Boolean)));
    again.hidden = !n;
  }
  const again = h('button', { type: 'button', class: 'btn plain', hidden: true, onclick: () => { endRun(); run = runOf(id); draw(); toast('Started again. Your photos are still in Photos.'); } }, icon('rotate-ccw'), 'Start again');
  const own = h('button', { type: 'button', class: 'btn plain', onclick: async e => {
    const btn = e.currentTarget, files = await pickImages({ multiple: true }); if (!files.length) return;
    btn.disabled = true; const got = []; for (const f of files.slice(0, 10)) try { got.push((await addPhoto(f, f.lastModified ? { createdAt: f.lastModified } : {})).id); } catch (err) { console.warn(err); }
    btn.disabled = false; if (!got.length) return toast('Those photos could not be opened'); if (files.length > 10) toast('Took the first 10 photos');
    run.extra = [...(run.extra || []), ...got]; run.draft = null; keepRun(run); go(`#/moment/${id}/done`);
  } }, icon('images'), 'Use photos I already took');
  root.append(h('div', { class: 'page gd-moment' }, h('header', { class: 'page-head' }, back(shootHome(), 'Back'), h('h1', {}, m.name)),
    h('p', { class: 'quiet gd-lead' }, 'Take these in any order. Skip what you don\'t need.'), list, h('div', { class: 'row gd-tools' }, own, again), dock));
  await draw();
  return () => { prints.forEach(p => p.stop()); urls.forEach(u => URL.revokeObjectURL(u)); };
}
