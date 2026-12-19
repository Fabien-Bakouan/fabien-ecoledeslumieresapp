import { h, icon, toast, busy, openModal, confirmBox, norm, safeUrl } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { backButton } from '../ui.js';
import { attachPicker, uploadContent, attachmentsView, keptFiles, kindOf } from '../attach.js';

let query = '';
/** Louange et adoration : chants avec audio, vidéo, liens et paroles. Seuls les admins autorisés publient. */
export async function worshipView(ctx) {
  const all = await api.listSongs();
  if (ctx.param) { const s = all.find((x) => x.id === ctx.param); return s ? detail(ctx, s) : h('div', { class: 'stack lg' }, backButton('#/louange'), h('div', { class: 'empty' }, 'Ce chant n\'existe plus.')); }
  const editor = can('worship');
  const list = h('div', { class: 'song-list' });
  const q = h('input', { type: 'search', placeholder: 'Rechercher un chant, un artiste, des paroles…', 'aria-label': 'Rechercher', value: query });
  const paint = () => {
    const n = norm(query);
    const rows = all.filter((s) => !n || norm(`${s.title} ${s.artist} ${s.lyrics}`).includes(n));
    let letter = '';
    const out = [];
    rows.forEach((s) => {
      const L = norm(s.title).charAt(0).toUpperCase();
      if (L !== letter && !n) { letter = L; out.push(h('div', { class: 'song-letter' }, L)); }
      const k = new Set((s.attachments || []).map((a) => kindOf(a.mime, a.name)));
      out.push(h('a', { class: 'song-row', href: `#/louange/${s.id}` },
        h('span', { class: 'song-ico' }, icon(k.has('video') ? 'video' : k.has('audio') ? 'play' : 'mic')),
        h('div', { class: 'grow' }, h('strong', null, s.title), h('div', { class: 'muted small' }, [s.artist, s.lyrics ? 'Paroles' : '', k.has('audio') ? 'Audio' : '', k.has('video') ? 'Vidéo' : '', s.link ? 'Lien' : ''].filter(Boolean).join(' · '))),
        icon('chevron')));
    });
    list.replaceChildren(...(out.length ? out : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-rose' }, icon('mic')),
      h('strong', null, all.length ? 'Aucun chant trouvé' : 'Aucun chant pour l\'instant'),
      h('p', { class: 'muted' }, all.length ? 'Essaie un autre mot.' : 'Les chants de louange et d\'adoration publiés par l\'équipe apparaîtront ici.'))]));
  };
  q.addEventListener('input', () => { query = q.value; paint(); });
  paint();
  return h('div', { class: 'stack lg' },
    h('section', { class: 'worship-hero' }, h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, 'Louange et adoration'), h('h1', null, 'Chantons à l\'Éternel'), h('p', null, `« Que tout ce qui respire loue l'Éternel ! » Psaume 150:6`)),
      editor ? h('button', { class: 'btn', type: 'button', onclick: () => songForm(null, ctx) }, icon('plus'), 'Ajouter un chant') : null),
    h('div', { class: 'search-box' }, icon('search'), q),
    list);
}

function detail(ctx, s) {
  const editor = can('worship'), dl = s.allow_download !== false;
  const link = s.link && safeUrl(s.link);
  return h('div', { class: 'stack lg' },
    h('div', { class: 'row between' }, backButton('#/louange'),
      editor ? h('div', { class: 'row' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => songForm(s, ctx) }, icon('edit'), 'Modifier'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer', onclick: async () => { if (await confirmBox(`Supprimer « ${s.title} » ?`, 'Supprimer')) { try { await api.deleteSong(s.id); location.hash = '#/louange'; } catch (e) { toast(e.message, true); } } } }, icon('trash'))) : null),
    h('article', { class: 'reading song' },
      h('div', { class: 'eyebrow' }, 'Louange et adoration'), h('h1', null, s.title), s.artist ? h('p', { class: 'muted' }, s.artist) : null,
      attachmentsView(s.attachments, 'content', { large: true, download: dl }),
      link ? h('a', { class: 'file-card', href: link, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon(/youtu|vimeo|facebook/.test(link) ? 'video' : 'link')), h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, /youtu/.test(link) ? 'Écouter sur YouTube' : 'Ouvrir le lien'), h('div', { class: 'muted small ell' }, link.replace(/^https:\/\//, ''))), icon('external')) : null,
      s.lyrics ? h('div', { class: 'lyrics' }, s.lyrics) : null,
      s.lyrics ? h('div', { class: 'reading-foot' }, h('button', { class: 'btn xs', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(`${s.title}\n\n${s.lyrics}`); toast('Paroles copiées'); } catch { toast('Copie impossible', true); } } }, icon('copy'), 'Copier les paroles')) : null));
}

function songForm(s, ctx) {
  const title = h('input', { id: 'sf-t', maxlength: 200, value: s?.title || '' });
  const artist = h('input', { id: 'sf-a', maxlength: 120, value: s?.artist || '', placeholder: 'Ex. Dena Mwana (facultatif)' });
  const lyrics = h('textarea', { id: 'sf-l', rows: 10, maxlength: 30000, placeholder: 'Paroles du chant (facultatif)' }); lyrics.value = s?.lyrics || '';
  const link = h('input', { id: 'sf-u', type: 'url', value: s?.link || '', placeholder: 'https://youtube.com/… (facultatif)' });
  const kept = keptFiles(s?.attachments || []);
  const picker = attachPicker({ big: true });
  const dl = h('input', { type: 'checkbox', checked: s ? s.allow_download !== false : true });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, icon('check'), s ? 'Enregistrer' : 'Publier');
  const form = h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(save, async () => {
    err.textContent = '';
    if (!title.value.trim()) { err.textContent = 'Donne le titre du chant.'; return; }
    const l = link.value.trim(); if (l && !/^https:\/\//.test(l)) { err.textContent = 'Le lien doit commencer par https://'; return; }
    if (kept.list().length + picker.files().length > 3) { err.textContent = '3 fichiers au maximum.'; return; }
    if (!(await confirmBox(s ? 'Enregistrer les modifications de ce chant ?' : 'Publier ce chant ? Tous les membres le verront.', s ? 'Enregistrer' : 'Publier'))) return;
    try {
      const added = picker.files().length ? await uploadContent('songs', picker.files()) : [];
      const row = { title: title.value.trim(), artist: artist.value.trim(), lyrics: lyrics.value.trim(), link: l || null, attachments: [...kept.list(), ...added], allow_download: dl.checked, updated_at: new Date().toISOString() };
      if (s) row.id = s.id; else row.created_by = state.userId;
      await api.saveSong(row); close(); toast(s ? 'Chant modifié' : 'Chant ajouté 🎶'); ctx.rerender();
    } catch (e2) { err.textContent = e2.message; }
  }); } },
    h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'sf-t' }, 'Titre'), title), h('div', { class: 'field' }, h('label', { for: 'sf-a' }, 'Artiste ou auteur'), artist)),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Audio ou vidéo (50 Mo max. chacun)'), kept.node, picker.node),
    h('div', { class: 'field' }, h('label', { for: 'sf-u' }, 'Lien (YouTube…)'), link),
    h('div', { class: 'field' }, h('label', { for: 'sf-l' }, 'Paroles'), lyrics),
    h('label', { class: 'check' }, dl, 'Les membres peuvent télécharger les fichiers'),
    err, h('div', { class: 'row end' }, save));
  const close = openModal(s ? 'Modifier le chant' : 'Ajouter un chant', form, { wide: true });
}
