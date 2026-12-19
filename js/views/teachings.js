import { h, icon, toast, busy, openModal, confirmBox, fmtDate, fmtShort, norm, safeUrl } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { backButton, pageDesc } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { attachPicker, uploadContent, attachmentsView, keptFiles, kindOf } from '../attach.js';
import { exportWord, exportPdf } from '../export-doc.js';
import { pickVerse } from './daily.js';

let sortBy = 'published', speakerFilter = '', query = '';
const kinds = (t) => { const k = new Set((t.attachments || []).map((a) => kindOf(a.mime, a.name))); if (t.link) k.add('link'); if (richToText(t.body)) k.add('text'); return k; };
const KIND_ICON = { video: ['video', 'Vidéo'], audio: ['mic', 'Audio'], text: ['file', 'Texte'], pdf: ['file', 'Document'], file: ['file', 'Document'], image: ['image', 'Image'], link: ['link', 'Lien'] };

/** Enseignements et prédications : texte, vidéo, audio. Tri par orateur, date de publication ou date de prédication. */
export async function teachingsView(ctx) {
  const all = await api.listTeachings();
  if (ctx.param) { const t = all.find((x) => x.id === ctx.param); return t ? detail(ctx, t) : h('div', { class: 'stack lg' }, backButton('#/enseignements'), h('div', { class: 'empty' }, 'Cet enseignement n\'existe plus.')); }
  const editor = can('teachings');
  const speakers = [...new Set(all.map((t) => t.speaker).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const list = h('div', { class: 'teach-list' });
  const q = h('input', { type: 'search', placeholder: 'Rechercher un titre, un thème…', 'aria-label': 'Rechercher', value: query });
  const sortSel = h('select', { 'aria-label': 'Trier par' },
    [['published', 'Les plus récents'], ['preached', 'Date de prédication'], ['speaker', 'Par orateur']].map(([v, l]) => h('option', { value: v, selected: v === sortBy }, l)));
  const spSel = h('select', { 'aria-label': 'Orateur' }, h('option', { value: '' }, 'Tous les orateurs'), speakers.map((s) => h('option', { value: s, selected: s === speakerFilter }, s)));
  const paint = () => {
    const n = norm(query);
    let rows = all.filter((t) => (!speakerFilter || t.speaker === speakerFilter) && (!n || norm(`${t.title} ${t.speaker} ${richToText(t.body)}`).includes(n)));
    rows = rows.sort(sortBy === 'speaker' ? (a, b) => (a.speaker || '~').localeCompare(b.speaker || '~', 'fr') || b.published_at.localeCompare(a.published_at)
      : sortBy === 'preached' ? (a, b) => (b.preached_on || '').localeCompare(a.preached_on || '') : (a, b) => b.published_at.localeCompare(a.published_at));
    list.replaceChildren(...(rows.length ? rows.map((t) => h('a', { class: 'teach-card', href: `#/enseignements/${t.id}` },
      h('span', { class: 'teach-ico' }, icon(kinds(t).has('video') ? 'video' : kinds(t).has('audio') ? 'mic' : 'book')),
      h('div', { class: 'grow' },
        h('strong', null, t.title),
        h('div', { class: 'muted small' }, [t.speaker, t.preached_on ? `prêché le ${fmtDate(t.preached_on)}` : `publié le ${fmtShort(t.published_at)}`].filter(Boolean).join(' · ')),
        h('div', { class: 'pills' }, [...kinds(t)].filter((k) => KIND_ICON[k]).map((k) => h('span', { class: 'pill xs' }, icon(KIND_ICON[k][0]), KIND_ICON[k][1])))),
      icon('chevron'))) : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-violet' }, icon('book')),
      h('strong', null, all.length ? 'Aucun résultat' : 'Aucun enseignement pour l\'instant'),
      h('p', { class: 'muted' }, all.length ? 'Essaie un autre mot ou un autre orateur.' : 'Les prédications et enseignements publiés par l\'équipe apparaîtront ici.'))]));
  };
  q.addEventListener('input', () => { query = q.value; paint(); });
  sortSel.onchange = () => { sortBy = sortSel.value; paint(); };
  spSel.onchange = () => { speakerFilter = spSel.value; paint(); };
  paint();
  return h('div', { class: 'stack lg' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Enseignements et prédications'), pageDesc('Enseignements et prédications', 'Réécoute, revois et relis la Parole partagée dans l\'École.')),
      editor ? h('button', { class: 'btn primary', type: 'button', onclick: () => teachingForm(null, ctx) }, icon('plus'), 'Publier un enseignement') : null),
    h('div', { class: 'filters' }, h('div', { class: 'search-box' }, icon('search'), q), h('div', { class: 'filter-sel' }, sortSel, spSel)),
    list);
}

function detail(ctx, t) {
  const editor = can('teachings'), dl = t.allow_download !== false;
  const link = t.link && safeUrl(t.link);
  const doc = { title: t.title, sub: [t.speaker, t.preached_on ? `Prêché le ${fmtDate(t.preached_on)}` : ''].filter(Boolean).join(' · '), html: t.body };
  return h('div', { class: 'stack lg' },
    h('div', { class: 'row between' }, backButton('#/enseignements'),
      editor ? h('div', { class: 'row' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => teachingForm(t, ctx) }, icon('edit'), 'Modifier'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer', onclick: async () => { if (await confirmBox(`Supprimer « ${t.title} » ?`, 'Supprimer')) { try { await api.deleteTeaching(t.id); location.hash = '#/enseignements'; } catch (e) { toast(e.message, true); } } } }, icon('trash'))) : null),
    h('article', { class: 'reading' },
      h('div', { class: 'eyebrow' }, 'Enseignement'), h('h1', null, t.title),
      h('div', { class: 'teach-meta' },
        t.speaker ? h('span', null, icon('user'), t.speaker) : null,
        t.preached_on ? h('span', null, icon('calendar'), `Prêché le ${fmtDate(t.preached_on)}`) : null,
        h('span', null, icon('clock'), `Publié le ${fmtShort(t.published_at)}`)),
      attachmentsView(t.attachments, 'content', { large: true, download: dl }),
      link ? h('a', { class: 'file-card', href: link, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon(/youtu|vimeo|facebook/.test(link) ? 'video' : 'link')), h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, /youtu/.test(link) ? 'Regarder sur YouTube' : 'Ouvrir le lien'), h('div', { class: 'muted small ell' }, link.replace(/^https:\/\//, ''))), icon('external')) : null,
      richToText(t.body) ? renderRich(t.body) : null,
      richToText(t.body) ? h('div', { class: 'reading-foot' }, dl
        ? [h('button', { class: 'btn xs', type: 'button', onclick: () => exportPdf(doc) }, icon('download'), 'PDF'), h('button', { class: 'btn xs', type: 'button', onclick: () => exportWord(doc) }, icon('download'), 'Word')]
        : h('span', { class: 'muted small no-dl' }, icon('lock'), 'Téléchargement désactivé')) : null));
}

function teachingForm(t, ctx) {
  const title = h('input', { id: 'tf-t', maxlength: 200, value: t?.title || '', required: true });
  const speaker = h('input', { id: 'tf-s', maxlength: 120, value: t?.speaker || '', placeholder: 'Ex. Pasteur Élie' });
  const preached = h('input', { id: 'tf-d', type: 'date', value: t?.preached_on || '' });
  const link = h('input', { id: 'tf-l', type: 'url', value: t?.link || '', placeholder: 'https://youtube.com/… (facultatif)' });
  const ed = richEditor(t?.body || '', { placeholder: 'Texte, notes ou résumé de l\'enseignement (facultatif)', onVerse: (ins) => pickVerse(ins) });
  const kept = keptFiles(t?.attachments || []);
  const picker = attachPicker({ big: true });
  const dl = h('input', { type: 'checkbox', checked: t ? t.allow_download !== false : true });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, icon('send'), t ? 'Enregistrer' : 'Publier');
  const form = h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(save, async () => {
    err.textContent = '';
    if (!title.value.trim()) { err.textContent = 'Donne un titre.'; return; }
    const l = link.value.trim(); if (l && !/^https:\/\//.test(l)) { err.textContent = 'Le lien doit commencer par https://'; return; }
    if (kept.list().length + picker.files().length > 3) { err.textContent = '3 fichiers au maximum (ex. une vidéo, un audio, un PDF).'; return; }
    if (!(await confirmBox(t ? 'Enregistrer les modifications de cet enseignement ?' : 'Publier cet enseignement ? Tous les membres le verront.', t ? 'Enregistrer' : 'Publier'))) return;
    try {
      const added = picker.files().length ? await uploadContent('teach', picker.files()) : [];
      const row = { title: title.value.trim(), speaker: speaker.value.trim(), preached_on: preached.value || null, link: l || null, body: ed.value, attachments: [...kept.list(), ...added], allow_download: dl.checked, updated_at: new Date().toISOString() };
      if (t) row.id = t.id; else row.created_by = state.userId;
      await api.saveTeaching(row); close(); toast(t ? 'Enseignement modifié' : 'Enseignement publié 🙏'); ctx.rerender();
    } catch (e2) { err.textContent = e2.message; }
  }); } },
    h('div', { class: 'field' }, h('label', { for: 'tf-t' }, 'Titre'), title),
    h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'tf-s' }, 'Orateur'), speaker), h('div', { class: 'field' }, h('label', { for: 'tf-d' }, 'Date de prédication'), preached)),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Vidéo, audio ou document (50 Mo max. chacun)'), kept.node, picker.node),
    h('div', { class: 'field' }, h('label', { for: 'tf-l' }, 'Lien vidéo (YouTube, Facebook…)'), link),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Texte'), ed.node),
    h('label', { class: 'check' }, dl, 'Les membres peuvent télécharger (fichiers, PDF, Word)'),
    err, h('div', { class: 'row end' }, save));
  const close = openModal(t ? 'Modifier l\'enseignement' : 'Publier un enseignement', form, { wide: true });
}
