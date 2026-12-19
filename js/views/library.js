import { LOGO_SMALL } from '../config.js';
import { shrinkImage } from '../image.js';
import { h, icon, toast, busy, empty, openModal, confirmBox, fmtBytes, fmtShort, safeUrl, slug } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead, pinButton, isPinned } from '../ui.js';
import { mediaView, kindOf } from '../attach.js';

const MAX = 50 * 1024 * 1024; // limite par fichier du plan Supabase gratuit
const kindIcon = (it) => it.kind === 'link' ? 'link' : /^video\//.test(it.mime || '') ? 'video' : /^image\//.test(it.mime || '') ? 'camera' : /pdf|word|epub|text/.test(it.mime || '') ? 'book' : 'file';

export async function libraryView(ctx) {
  const items = await api.listLibrary();
  const canEdit = can('documents');
  const folderList = h('datalist', { id: 'lib-folders' }, [...new Set(items.map((i) => i.folder).filter(Boolean))].map((f) => h('option', { value: f })));
  const del = (it) => deleteLibraryEntry(it, ctx.rerender);
  const edit = (it) => editLibraryEntry(it, items, ctx.rerender);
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
  const add = () => addLibraryForm(items, () => ctx.rerender());
  const row = (it) => libraryCard(it, { canEdit, onEdit: () => edit(it), onDelete: () => del(it), onPin: () => ctx.rerender() });
  const sortPinned = (l) => [...l].sort((x, y) => isPinned('library', y.id) - isPinned('library', x.id));
  const loose = sortPinned(items.filter((i) => !i.folder));
  const folders = [...new Set(items.map((i) => i.folder).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr'));
  const list = items.length ? h('div', { class: 'stack lg' },
    loose.length ? h('div', { class: 'stack' }, loose.map(row)) : null,
    folders.map((f) => { const its = sortPinned(items.filter((i) => i.folder === f));
      return h('section', { class: 'stack' }, h('div', { class: 'folder-head' }, h('h2', null, icon('layers'), ' ', f, h('span', { class: 'muted small' }, ` (${its.length})`)),
        canEdit ? h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => renameFolder(f, its) }, icon('edit'), 'Renommer'), h('button', { class: 'btn sm ghost danger', type: 'button', onclick: () => delFolder(f, its) }, icon('trash'), 'Supprimer le dossier')) : null),
        its.map(row)); })) : empty('Aucun document pour le moment.');
  return h('div', { class: 'stack lg' }, pageHead('Documents', 'Livres, enseignements, vidéos et photos à garder sous la main, rangés par dossier.',
    canEdit ? h('button', { class: 'btn primary', type: 'button', onclick: add }, icon('plus'), 'Ajouter') : null), list);
}

/** Supprimer un document ou un post (admins avec le droit « documents »). */
export async function deleteLibraryEntry(it, onDone) {
  if (!(await confirmBox(`Supprimer « ${it.title} » pour tous les membres ?`, 'Supprimer'))) return;
  try { await api.deleteLibraryItem(it.id); if (it.storage_path) await api.removeFiles('library', [it.storage_path]).catch(() => {}); toast('Supprimé'); onDone && onDone(); } catch (e) { toast(e.message, true); }
}

/** Modifier un document ou un post : titre, description, dossier, lien, et remplacer le fichier. */
export function editLibraryEntry(it, items, onDone) {
  const title = h('input', { id: 'le-t', maxlength: 160, value: it.title });
  const desc = h('textarea', { id: 'le-d', rows: 4, maxlength: 1000 }, it.description || '');
  const folderList = h('datalist', { id: 'le-folders' }, [...new Set((items || []).map((i) => i.folder).filter(Boolean))].map((f) => h('option', { value: f })));
  const folder = h('input', { id: 'le-fo', maxlength: 80, list: 'le-folders', value: it.folder || '' });
  const url = it.kind === 'link' ? h('input', { type: 'url', id: 'le-u', value: it.url || '' }) : null;
  const file = it.kind === 'file' ? h('input', { type: 'file', id: 'le-f' }) : null;
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = ''; const t = title.value.trim(); if (!t) { err.textContent = 'Le titre est obligatoire.'; return; }
    const patch = { title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, updated_at: new Date().toISOString() };
    if (url) { const u = safeUrl(url.value); if (!u) { err.textContent = 'Le lien doit commencer par https://'; return; } patch.url = u; }
    const nf = file && file.files[0] ? await shrinkImage(file.files[0]) : null;
    if (nf && nf.size > MAX) { err.textContent = 'Ce fichier dépasse 50 Mo. Mets-le sur YouTube ou Drive, puis ajoute le lien.'; return; }
    try {
      if (nf) {
        const path = `${crypto.randomUUID()}-${slug(nf.name)}`;
        await api.uploadTo('library', path, nf);
        Object.assign(patch, { storage_path: path, mime: nf.type || null, size_bytes: nf.size });
      }
      await api.updateLibraryItem(it.id, patch);
      if (nf && it.storage_path) await api.removeFiles('library', [it.storage_path]).catch(() => {});
      close(); toast('Modifications enregistrées'); onDone && onDone();
    } catch (e) { err.textContent = e.message; }
  }) }, 'Enregistrer');
  const close = openModal('Modifier la publication', h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'le-t' }, 'Titre'), title),
    h('div', { class: 'field' }, h('label', { for: 'le-d' }, 'Description'), desc),
    h('div', { class: 'field' }, h('label', { for: 'le-fo' }, 'Dossier'), folder, folderList),
    url ? h('div', { class: 'field' }, h('label', { for: 'le-u' }, 'Adresse du lien'), url) : null,
    file ? h('div', { class: 'field' }, h('label', { for: 'le-f' }, 'Remplacer le fichier (facultatif)'), file, h('span', { class: 'hint' }, 'Laisse vide pour garder le fichier actuel.')) : null,
    h('p', { class: 'hint' }, 'Les modifications seront visibles par tous les membres.'),
    err, h('div', { class: 'row end' }, save)), { wide: true });
}

/** Carte d'un document, avec aperçu direct de la photo ou de la vidéo (comme un post). */
export function libraryCard(it, { canEdit = false, onEdit, onDelete, onPin, post = false } = {}) {
  const k = it.kind === 'link' ? 'link' : kindOf(it.mime, it.storage_path);
  const preview = it.kind === 'link'
    ? h('a', { class: 'file-card', href: safeUrl(it.url) || '#', target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon('link')),
        h('div', { class: 'grow' }, h('div', { class: 'ell strong' }, (safeUrl(it.url) || '').replace(/^https:\/\//, '').slice(0, 60)), h('div', { class: 'muted small' }, 'Lien externe')), icon('external'))
    : mediaView('library', { path: it.storage_path, mime: it.mime, name: (it.storage_path || '').replace(/^[0-9a-f-]{37}/, '') || it.title, size: it.size_bytes }, { large: true });
  const tools = h('div', { class: 'post-tools' }, pinButton('library', it.id, onPin),
    canEdit && onEdit ? h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Modifier ${it.title}`, onclick: onEdit }, icon('edit')) : null,
    canEdit && onDelete ? h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Supprimer ${it.title}`, onclick: onDelete }, icon('trash')) : null);
  return h('article', { class: 'post' + (k === 'image' || k === 'video' ? ' has-media' : '') },
    h('header', { class: 'post-head' }, h('img', { class: 'post-avatar', src: LOGO_SMALL, alt: '' }),
      h('div', { class: 'grow' }, h('div', { class: 'strong' }, post ? 'École des Lumières' : it.title), h('div', { class: 'muted small' }, [fmtShort(it.created_at), it.folder && post ? it.folder : null].filter(Boolean).join(' · '))), tools),
    post ? h('h3', { class: 'post-title' }, it.title) : null,
    it.description ? h('p', { class: 'post-text' }, it.description) : null,
    preview);
}

/** Formulaire d'ajout (Documents et Posts). */
export function addLibraryForm(items, onDone) {
  const folderList = h('datalist', { id: 'lib-folders-add' }, [...new Set((items || []).map((i) => i.folder).filter(Boolean))].map((f) => h('option', { value: f })));
  const title = h('input', { id: 'lib-t', maxlength: 160, placeholder: 'Ex. Enseignement du samedi 14 décembre' });
  const desc = h('textarea', { id: 'lib-d', rows: 3, maxlength: 1000, placeholder: 'Quelques mots pour présenter (facultatif)' });
  const folder = h('input', { id: 'lib-fo', maxlength: 80, list: 'lib-folders-add', placeholder: 'Dossier (facultatif), ex. Cours de louange' });
  const tabs = h('div', { class: 'seg' });
  let mode = 'file';
  const file = h('input', { type: 'file', id: 'lib-f', class: 'sr' });
  const chosen = h('div', { class: 'dz-chosen', hidden: true });
  const dz = h('label', { class: 'dropzone big', for: 'lib-f' }, h('span', { class: 'dz-ico' }, icon('paperclip')),
    h('span', null, h('strong', null, 'Choisir un fichier'), h('span', { class: 'muted small' }, 'Photo, vidéo, PDF, Word, PowerPoint… jusqu\'à 50 Mo')));
  file.addEventListener('change', () => {
    const f = file.files[0]; chosen.hidden = !f; if (!f) return;
    const k = kindOf(f.type, f.name), prev = h('span', { class: 'dz-prev' });
    if (k === 'image') prev.append(h('img', { src: URL.createObjectURL(f), alt: '' })); else prev.append(icon(k === 'video' ? 'video' : 'file'));
    chosen.replaceChildren(prev, h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, f.name), h('div', { class: f.size > MAX ? 'err small' : 'muted small' }, f.size > MAX ? `${fmtBytes(f.size)} : trop lourd (50 Mo maximum)` : fmtBytes(f.size))),
      h('label', { class: 'btn xs ghost', for: 'lib-f' }, 'Changer'));
    if (!title.value.trim()) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  });
  const url = h('input', { type: 'url', id: 'lib-u', placeholder: 'https://…' });
  const fFile = h('div', { class: 'stack sm' }, dz, file, chosen);
  const fUrl = h('div', { class: 'field', hidden: true }, h('label', { for: 'lib-u' }, 'Adresse du lien (YouTube, Drive…)'), url);
  const setMode = (m) => { mode = m; fFile.hidden = m !== 'file'; fUrl.hidden = m !== 'link'; tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m))); };
  [['file', 'Un fichier'], ['link', 'Un lien']].forEach(([m, l]) => tabs.append(h('button', { type: 'button', dataset: { m }, onclick: () => setMode(m) }, l)));
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    const t = title.value.trim(); if (!t) { err.textContent = 'Donne un titre.'; return; }
    try {
      if (mode === 'link') {
        const u = safeUrl(url.value); if (!u) { err.textContent = 'Le lien doit commencer par https://'; return; }
        if (!(await confirmBox('Publier ce lien ? Tous les membres le verront.', 'Publier'))) return;
        await api.addLibraryItem({ title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, kind: 'link', url: u, created_by: state.userId });
      } else {
        const f0 = file.files[0]; if (!f0) { err.textContent = 'Choisis un fichier.'; return; }
        const f = await shrinkImage(f0);
        if (f.size > MAX) { err.textContent = 'Ce fichier dépasse 50 Mo. Mets-le sur YouTube ou Drive, puis ajoute le lien.'; return; }
        if (!(await confirmBox('Publier ce fichier ? Tous les membres le verront.', 'Publier'))) return;
        save.lastChild.textContent = 'Envoi en cours…';
        const path = `${crypto.randomUUID()}-${slug(f.name)}`;
        await api.uploadTo('library', path, f);
        try { await api.addLibraryItem({ title: t, description: desc.value.trim() || null, folder: folder.value.trim() || null, kind: 'file', storage_path: path, mime: f.type || null, size_bytes: f.size, created_by: state.userId }); }
        catch (e) { await api.removeFiles('library', [path]); throw e; }
      }
      close(); toast('Publié : les membres le voient déjà'); onDone && onDone();
    } catch (e) { err.textContent = e.message; save.lastChild.textContent = 'Publier'; }
  }) }, icon('send'), h('span', null, 'Publier'));
  setMode('file');
  const close = openModal('Publier un document', h('div', { class: 'stack' }, tabs, fFile, fUrl,
    h('div', { class: 'field' }, h('label', { for: 'lib-t' }, 'Titre'), title), h('div', { class: 'field' }, h('label', { for: 'lib-d' }, 'Description'), desc),
    h('div', { class: 'field' }, h('label', { for: 'lib-fo' }, 'Dossier'), folder, folderList), err, h('div', { class: 'row end' }, save)), { wide: true });
}
