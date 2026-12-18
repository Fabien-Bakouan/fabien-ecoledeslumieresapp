import { h, icon, toast, busy, empty, openModal, confirmBox, fmtBytes, fmtShort, safeUrl, slug } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead, pinButton, isPinned } from '../ui.js';

const MAX = 50 * 1024 * 1024;
const kindIcon = (it) => it.kind === 'link' ? 'link' : /^video\//.test(it.mime || '') ? 'video' : /^image\//.test(it.mime || '') ? 'camera' : /pdf|word|epub|text/.test(it.mime || '') ? 'book' : 'file';

export async function libraryView(ctx) {
  const items = await api.listLibrary();
  const canEdit = can('documents');
  const folderList = h('datalist', { id: 'lib-folders' }, [...new Set(items.map((i) => i.folder).filter(Boolean))].map((f) => h('option', { value: f })));
  const open = async (it) => {
    try {
      const url = it.kind === 'link' ? safeUrl(it.url) : await api.fileUrl('library', it.storage_path);
      if (!url) throw new Error('Lien invalide');
      window.open(url, '_blank', 'noopener');
    } catch (e) { toast(e.message, true); }
  };
  const del = async (it) => {
    if (!(await confirmBox(`Supprimer « ${it.title} » pour tous les membres ?`, 'Supprimer'))) return;
    try { await api.deleteLibraryItem(it.id); if (it.storage_path) await api.removeFiles('library', [it.storage_path]); toast('Supprimé'); ctx.rerender(); } catch (e) { toast(e.message, true); }
  };
  const edit = (it) => {
    const title = h('input', { id: 'le-t', maxlength: 160, value: it.title });
    const desc = h('textarea', { id: 'le-d', rows: 3, maxlength: 1000 }, it.description || '');
    const folder = h('input', { id: 'le-fo', maxlength: 80, list: 'lib-folders', value: it.folder || '' });
    const url = it.kind === 'link' ? h('input', { type: 'url', id: 'le-u', value: it.url || '' }) : null;
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
      err.textContent = ''; const t = title.value.trim(); if (!t) { err.textContent = 'Le titre est obligatoire.'; return; }
      const patch = { title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, updated_at: new Date().toISOString() };
      if (url) { const u = safeUrl(url.value); if (!u) { err.textContent = 'Le lien doit commencer par https://'; return; } patch.url = u; }
      if (!(await confirmBox('Enregistrer les modifications de ce document ? Elles seront visibles par tous les membres.', 'Enregistrer'))) return;
      try { await api.updateLibraryItem(it.id, patch); close(); toast('Document modifié'); ctx.rerender(); } catch (e) { err.textContent = e.message; }
    }) }, 'Enregistrer');
    const close = openModal('Modifier le document', h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'le-t' }, 'Titre'), title), h('div', { class: 'field' }, h('label', { for: 'le-d' }, 'Description'), desc),
      h('div', { class: 'field' }, h('label', { for: 'le-fo' }, 'Dossier'), folder, folderList), url ? h('div', { class: 'field' }, h('label', { for: 'le-u' }, 'Adresse du lien'), url) : null, err, h('div', { class: 'row end' }, save)));
  };
  const renameFolder = async (name, its) => {
    const inp = h('input', { id: 'rf', maxlength: 80, value: name });
    const save = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const v = inp.value.trim() || null;
      if (!(await confirmBox(`Renommer le dossier « ${name} » ?`, 'Renommer'))) return;
      try { for (const it of its) await api.updateLibraryItem(it.id, { folder: v }); close(); toast('Dossier renommé'); ctx.rerender(); } catch (e) { toast(e.message, true); }
    } }, 'Renommer');
    const close = openModal('Renommer le dossier', h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'rf' }, 'Nouveau nom (vide = sortir du dossier)'), inp), h('div', { class: 'row end' }, save)));
  };
  const delFolder = async (name, its) => {
    if (!(await confirmBox(`Supprimer le dossier « ${name} » et ses ${its.length} document(s) pour tous les membres ? Cette action est définitive.`, 'Tout supprimer'))) return;
    try { for (const it of its) { await api.deleteLibraryItem(it.id); if (it.storage_path) await api.removeFiles('library', [it.storage_path]); } toast('Dossier supprimé'); ctx.rerender(); } catch (e) { toast(e.message, true); }
  };
  const add = () => {
    const title = h('input', { id: 'lib-t', maxlength: 160, placeholder: 'Titre' });
    const desc = h('textarea', { id: 'lib-d', rows: 3, maxlength: 1000, placeholder: 'Description (facultatif)' });
    const folder = h('input', { id: 'lib-fo', maxlength: 80, list: 'lib-folders', placeholder: 'Dossier (facultatif), ex. Cours de louange' });
    const mode = h('select', { id: 'lib-m' }, h('option', { value: 'file' }, 'Un fichier (livre, PDF, Word, PowerPoint, Excel, vidéo, image…)'), h('option', { value: 'link' }, 'Un lien (https://…)'));
    const file = h('input', { type: 'file', id: 'lib-f' });
    const url = h('input', { type: 'url', id: 'lib-u', placeholder: 'https://…' });
    const fFile = h('div', { class: 'field' }, h('label', { for: 'lib-f' }, 'Fichier (50 Mo maximum)'), file);
    const fUrl = h('div', { class: 'field', hidden: true }, h('label', { for: 'lib-u' }, 'Adresse du lien'), url);
    mode.addEventListener('change', () => { fFile.hidden = mode.value !== 'file'; fUrl.hidden = mode.value !== 'link'; });
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
      err.textContent = '';
      const t = title.value.trim(); if (!t) { err.textContent = 'Donne un titre.'; return; }
      try {
        if (mode.value === 'link') {
          const u = safeUrl(url.value); if (!u) { err.textContent = 'Le lien doit commencer par https://'; return; }
          await api.addLibraryItem({ title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, kind: 'link', url: u, created_by: state.userId });
        } else {
          const f = file.files[0]; if (!f) { err.textContent = 'Choisis un fichier.'; return; }
          if (f.size > MAX) { err.textContent = 'Ce fichier dépasse 50 Mo. Mets-le ailleurs (YouTube, Drive…) et ajoute le lien.'; return; }
          const path = `${crypto.randomUUID()}-${slug(f.name)}`;
          await api.uploadTo('library', path, f);
          try { await api.addLibraryItem({ title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, kind: 'file', storage_path: path, mime: f.type || null, size_bytes: f.size, created_by: state.userId }); }
          catch (e) { await api.removeFiles('library', [path]); throw e; }
        }
        close(); toast('Ajouté à la bibliothèque'); ctx.rerender();
      } catch (e) { err.textContent = e.message; }
    }) }, 'Ajouter');
    const close = openModal('Ajouter un document', h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'lib-t' }, 'Titre'), title), h('div', { class: 'field' }, h('label', { for: 'lib-d' }, 'Description'), desc), h('div', { class: 'field' }, h('label', { for: 'lib-fo' }, 'Dossier'), folder, folderList),
      h('div', { class: 'field' }, h('label', { for: 'lib-m' }, 'Type'), mode), fFile, fUrl, err, h('div', { class: 'row end' }, save)));
  };
  const row = (it) => h('div', { class: 'card item-row' },
    h('div', { class: 'ico-box' }, icon(kindIcon(it))),
    h('div', { class: 'grow stack' }, h('strong', null, it.title), it.description ? h('p', { class: 'muted small' }, it.description) : null,
      h('div', { class: 'muted small' }, [it.kind === 'link' ? 'Lien' : fmtBytes(it.size_bytes), fmtShort(it.created_at)].filter(Boolean).join(' · '))),
    h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => open(it) }, icon(it.kind === 'link' ? 'link' : 'download'), it.kind === 'link' ? 'Ouvrir' : 'Ouvrir / télécharger'),
      pinButton('library', it.id, () => ctx.rerender()),
      canEdit ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Modifier ${it.title}`, onclick: () => edit(it) }, icon('edit')) : null,
      canEdit ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Supprimer ${it.title}`, onclick: () => del(it) }, icon('trash')) : null));
  const sortPinned = (l) => [...l].sort((x, y) => isPinned('library', y.id) - isPinned('library', x.id));
  const loose = sortPinned(items.filter((i) => !i.folder));
  const folders = [...new Set(items.map((i) => i.folder).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr'));
  const list = items.length ? h('div', { class: 'stack lg' },
    loose.length ? h('div', { class: 'stack' }, loose.map(row)) : null,
    folders.map((f) => { const its = sortPinned(items.filter((i) => i.folder === f));
      return h('section', { class: 'stack' }, h('div', { class: 'folder-head' }, h('h2', null, icon('layers'), ' ', f, h('span', { class: 'muted small' }, ` (${its.length})`)),
        canEdit ? h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => renameFolder(f, its) }, icon('edit'), 'Renommer'), h('button', { class: 'btn sm ghost danger', type: 'button', onclick: () => delFolder(f, its) }, icon('trash'), 'Supprimer le dossier')) : null),
        its.map(row)); })) : empty('Aucun document pour le moment.');
  return h('div', { class: 'stack lg' }, pageHead('Documents', 'Livres, fichiers, vidéos, images et liens partagés avec les membres.',
    canEdit ? h('button', { class: 'btn primary', type: 'button', onclick: add }, icon('plus'), 'Ajouter') : null), list);
}
