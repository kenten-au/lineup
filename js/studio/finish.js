// The end of the simple path: the set gets matching light and color, a layout is chosen, and one button saves it.
import { h, icon, go, toast } from '../ui.js';
import { getPhoto, setEdited, updatePhoto, saveDraft, getDraft, isQuotaError } from '../store.js';
import { momentById, runOf, keepRun, taken } from '../data/moments.js';
import { NEW_EDIT } from '../photos/looks.js';
import { back, shootHome } from '../guide/common.js';
import { RATIOS, slidesOf } from './templates.js';
import { compose } from './suggest.js';
import { Bank, mini, loadType, release } from './render.js';
import { openExport } from './export.js';

/** Ways to lay out this many photos, shown as small pictures instead of names. */
const waysFor = n => n === 1 ? ['each'] : n < 5 ? ['each', 'grid', 'matte'] : ['hero', 'each', 'grid', 'mix'];
export async function render(root, { id }) {
  const m = momentById(id), run = m && runOf(id), recs = m ? (await Promise.all(taken(m, run).map(getPhoto))).filter(Boolean) : [];
  if (!recs.length) return go(m ? '#/moment/' + id : shootHome());
  let dead = false, doc = null, way = 0; const bank = new Bank(), page = h('div', { class: 'page stack st-done' }); root.append(page);
  const bar = h('progress', { max: recs.length, value: 0, 'aria-label': 'Finishing your photos' });
  page.append(h('h1', {}, 'Finishing your photos'), bar);
  const made = [];
  for (const r of recs) {
    if (dead) return;
    // Anything already edited by hand stays exactly as it is.
    if (!r.edited || (r.edited.light && r.edited.light.look === 'none' && !r.edited.recipe && Object.keys(r.edited.light.delta).join() === 'exposure')) try {
      const had = r.edited?.light?.delta?.exposure || 0, light = { ...NEW_EDIT, look: m.finish.look, delta: { ...m.finish.delta, exposure: (m.finish.delta.exposure || 0) + had } };
      const { renderEdit } = await import('../photos/develop-render.js'), out = await renderEdit(r.blob, { light }); if (dead) return;
      if (out) { const next = await setEdited(r.id, out.blob, { light, wasSaved: r.savedAt }); if (next) { made.push([r.id, r.edited]); Object.assign(r, next); } }
    } catch (e) { console.warn('Left as taken', e); if (isQuotaError(e)) { toast('This device is out of space, so the light and color were left as they are.'); break; } }
    bar.value++;
  }
  await Promise.all([bank.add(recs), loadType()]); if (dead) return;
  const use = bank.photos(recs.map(r => r.id)), ids = use.map(p => p.id), faces = {};
  const docs = () => waysFor(use.length).map(w => compose(w, use)).filter(Boolean); let options = docs();
  const show = h('div', { class: 'st-show', tabindex: '0', role: 'group', 'aria-label': 'Your post. Swipe to see every slide.' }), picks = h('div', { class: 'st-ways', role: 'group', 'aria-label': 'Layout' });
  async function keep() { try { const had = run.draft && await getDraft(run.draft); doc = await saveDraft({ ...(had || { name: m.name, caption: '' }), photos: ids, ratio: options[way].ratio, mode: options[way].mode || 'post', sections: options[way].sections, faces }); run.draft = doc.id; keepRun(run); } catch (e) { console.warn(e); doc ||= { ...options[way], photos: ids, faces, name: m.name }; } }
  function draw() {
    const o = options[way], r = RATIOS[o.ratio], all = slidesOf(o), w = Math.min(420, Math.round((page.clientWidth - 32) * (all.length > 1 ? .84 : 1)), Math.round(innerHeight * .46 * r.w / r.h));
    release(show); show.replaceChildren(...all.map(x => mini(x.section, x.part, r, w, bank)));
    release(picks); picks.replaceChildren(...(options.length > 1 ? options.map((d, i) => h('button', { type: 'button', 'aria-pressed': String(i === way), 'aria-label': `Layout ${i + 1} of ${options.length}`, onclick: () => { way = i; show.scrollLeft = 0; draw(); keep(); } }, slidesOf(d).slice(0, 2).map(x => mini(x.section, x.part, RATIOS[d.ratio], 44, bank)))) : []));
  }
  await keep(); if (dead) return;
  const undo = h('button', { type: 'button', class: 'btn', onclick: async () => { undo.disabled = true; for (const [pid, was] of made) await updatePhoto(pid, { edited: was || null }); toast('Back to the light you had'); for (const [pid] of made) { bank.drop(pid); await bank.add([await getPhoto(pid)]); } undo.remove(); draw(); } }, icon('undo-2'), 'Undo the light and color');
  page.replaceChildren(h('header', { class: 'page-head' }, back('#/moment/' + id, 'Back to the shots'), h('h1', {}, 'Your post is ready')), show, picks,
    h('button', { type: 'button', class: 'btn primary wide', onclick: async () => { const d = run.draft && await getDraft(run.draft) || doc; openExport(d, bank, () => { if (d.id) saveDraft(d).catch(console.warn); }); } }, icon('download'), 'Save to my phone'),
    h('details', { class: 'gd-fold' }, h('summary', {}, h('span', {}, 'Change something'), icon('chevron-down')), h('div', { class: 'stack tight' },
      made.length ? h('p', {}, `Lineup ${m.did}. The originals are kept.`) : null,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => go(run.draft ? '#/create/' + run.draft : '#/create/new?photos=' + ids.join(',')) }, icon('layout-grid'), 'Edit the layout'), made.length ? undo : null),
      h('p', { class: 'quiet small' }, 'To change one photo, open it in Photos.'))));
  draw();
  bank.look(ids, faces).then(found => { if (found && !dead) { options = docs(); draw(); keep(); } });
  return () => { dead = true; release(page); bank.dispose(); };
}
