import { h, icon, empty } from '../util.js';
import { can } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { kindOf } from '../attach.js';
import { socialBar } from '../post-social.js';
import { libraryCard, addLibraryForm, editLibraryEntry, deleteLibraryEntry } from './library.js';

/** Fil des publications de l'administration : photos et vidéos visibles directement, comme sur Facebook. */
export async function postsView(ctx) {
  const items = await api.listLibrary();
  const social = await api.postSocial(items.map((i) => i.id)).catch(() => ({}));
  let filter = 'all';
  const feed = h('div', { class: 'feed' });
  const kinds = { all: 'Tout', image: 'Photos', video: 'Vidéos', doc: 'Documents' };
  const match = (it) => { const k = it.kind === 'link' ? 'doc' : kindOf(it.mime, it.storage_path); return filter === 'all' || filter === k || (filter === 'doc' && !['image', 'video'].includes(k)); };
  const chips = h('div', { class: 'chips', role: 'tablist' });
  const paint = () => {
    chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === filter)));
    const list = items.filter(match);
    feed.replaceChildren(...(list.length ? list.map((it) => { const card = libraryCard(it, { post: true, onPin: () => {}, canEdit: can('documents'), onEdit: () => editLibraryEntry(it, items, ctx.rerender), onDelete: () => deleteLibraryEntry(it, ctx.rerender) }); card.append(socialBar(it, social[it.id])); return card; }) : [empty('Rien à afficher ici pour le moment.')]));
  };
  Object.entries(kinds).forEach(([k, l]) => chips.append(h('button', { type: 'button', role: 'tab', class: 'chip', dataset: { k }, onclick: () => { filter = k; paint(); } }, l)));
  paint();
  return h('div', { class: 'stack lg posts' },
    pageHead('Posts', 'Photos, vidéos et documents partagés par l\'École.',
      can('documents') ? h('button', { class: 'btn primary', type: 'button', onclick: () => addLibraryForm(items, ctx.rerender) }, icon('plus'), 'Publier') : null),
    chips, feed);
}
