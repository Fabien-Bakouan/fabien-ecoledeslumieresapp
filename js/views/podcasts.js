import { h, icon, toast, busy, openModal, confirmBox, fmtDate, fmtShort, norm, safeUrl } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { backButton } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { attachPicker, uploadContent, attachmentsView, keptFiles, kindOf } from '../attach.js';

let query = '', hostFilter = '';
const kinds = (p) => { const k = new Set((p.attachments || []).map((a) => kindOf(a.mime, a.name))); if (p.link) k.add('link'); return k; };
const KIND = { video: ['video', 'Vidéo'], audio: ['mic', 'Audio'], link: ['link', 'Lien'] };

/** Podcasts : épisodes audio ou vidéo publiés par les administrateurs autorisés. Pas de limite de durée. */
export async function podcastsView(ctx) {
  const all = await api.listPodcasts();
  if (ctx.param) { const p = all.find((x) => x.id === ctx.param); return p ? detail(ctx, p) : h('div', { class: 'stack lg' }, backButton('#/podcasts'), h('div', { class: 'empty' }, 'Ce podcast n\'existe plus.')); }
  const editor = can('podcasts');
  const hosts = [...new Set(all.map((p) => p.host).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const list = h('div', { class: 'teach-list' });
  const q = h('input', { type: 'search', placeholder: 'Rechercher un épisode…', 'aria-label': 'Rechercher', value: query });
  const hostSel = h('select', { 'aria-label': 'Animateur' }, h('option', { value: '' }, 'Tous les animateurs'), hosts.map((s) => h('option', { value: s, selected: s === hostFilter }, s)));
  const paint = () => {
    const n = norm(query);
    const rows = all.filter((p) => (!hostFilter || p.host === hostFilter) && (!n || norm(`${p.title} ${p.host} ${richToText(p.body)}`).includes(n)));
    list.replaceChildren(...(rows.length ? rows.map((p) => h('a', { class: 'teach-card', href: `#/podcasts/${p.id}` },
      h('span', { class: 'teach-ico pod-ico' }, icon(kinds(p).has('video') ? 'video' : 'mic')),
      h('div', { class: 'grow' },
        h('strong', null, p.title),
        h('div', { class: 'muted small' }, [p.host, p.episode_on ? fmtDate(p.episode_on) : `publié le ${fmtShort(p.published_at)}`].filter(Boolean).join(' · ')),
        h('div', { class: 'pills' }, [...kinds(p)].filter((k) => KIND[k]).map((k) => h('span', { class: 'pill xs' }, icon(KIND[k][0]), KIND[k][1])))),
      icon('chevron'))) : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-violet' }, icon('mic')),
      h('strong', null, all.length ? 'Aucun résultat' : 'Aucun podcast pour l\'instant'),
      h('p', { class: 'muted' }, all.length ? 'Essaie un autre mot.' : 'Les podcasts publiés par l\'équipe apparaîtront ici.'))]));
  };
  q.addEventListener('input', () => { query = q.value; paint(); });
  hostSel.onchange = () => { hostFilter = hostSel.value; paint(); };
  paint();
  return h('div', { class: 'stack lg' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Podcasts'), h('p', null, 'Écoute ou regarde les podcasts de l\'École, aussi longs soient-ils.')),
      editor ? h('button', { class: 'btn primary', type: 'button', onclick: () => podcastForm(null, ctx) }, icon('plus'), 'Publier un podcast') : null),
    h('div', { class: 'filters' }, h('div', { class: 'search-box' }, icon('search'), q), hosts.length ? h('div', { class: 'filter-sel' }, hostSel) : null),
    list);
}

function detail(ctx, p) {
  const editor = can('podcasts'), dl = p.allow_download !== false;
  const link = p.link && safeUrl(p.link);
  return h('div', { class: 'stack lg' },
    h('div', { class: 'row between' }, backButton('#/podcasts'),
      editor ? h('div', { class: 'row' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => podcastForm(p, ctx) }, icon('edit'), 'Modifier'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer', onclick: async () => { if (await confirmBox(`Supprimer le podcast « ${p.title} » ?`, 'Supprimer')) { try { await api.deletePodcast(p.id); toast('Podcast supprimé'); location.hash = '#/podcasts'; } catch (e) { toast(e.message, true); } } } }, icon('trash'))) : null),
    h('article', { class: 'reading' },
      h('div', { class: 'eyebrow' }, 'Podcast'), h('h1', null, p.title),
      h('div', { class: 'teach-meta' },
        p.host ? h('span', null, icon('user'), p.host) : null,
        p.episode_on ? h('span', null, icon('calendar'), fmtDate(p.episode_on)) : null,
        h('span', null, icon('clock'), `Publié le ${fmtShort(p.published_at)}`)),
      attachmentsView(p.attachments, 'content', { large: true, download: dl }),
      link ? h('a', { class: 'file-card', href: link, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon(/youtu|vimeo|facebook|spotify|soundcloud/.test(link) ? 'video' : 'link')),
        h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, /youtu/.test(link) ? 'Regarder sur YouTube' : /spotify|soundcloud|deezer/.test(link) ? 'Écouter le podcast' : 'Ouvrir le lien'), h('div', { class: 'muted small ell' }, link))) : null,
      richToText(p.body) ? renderRich(p.body) : null));
}

function podcastForm(p, ctx) {
  const title = h('input', { id: 'pf-t', maxlength: 200, value: p?.title || '', required: true });
  const host = h('input', { id: 'pf-h', maxlength: 120, value: p?.host || '', placeholder: 'Ex. Frère Daniel' });
  const day = h('input', { id: 'pf-d', type: 'date', value: p?.episode_on || '' });
  const link = h('input', { id: 'pf-l', type: 'url', value: p?.link || '', placeholder: 'https://youtube.com/… ou Spotify, Drive (facultatif)' });
  const ed = richEditor(p?.body || '', { placeholder: 'Présentation de l\'épisode (facultatif)' });
  const kept = keptFiles(p?.attachments || []);
  const picker = attachPicker({ big: true });
  const dl = h('input', { type: 'checkbox', checked: p ? p.allow_download !== false : true });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, icon('send'), p ? 'Enregistrer' : 'Publier');
  const form = h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); busy(save, async () => {
    err.textContent = '';
    if (!title.value.trim()) { err.textContent = 'Donne un titre.'; return; }
    const l = link.value.trim(); if (l && !safeUrl(l)) { err.textContent = 'Le lien doit commencer par https://'; return; }
    if (!l && !kept.list().length && !picker.files().length) { err.textContent = 'Ajoute un fichier audio ou vidéo, ou un lien.'; return; }
    if (kept.list().length + picker.files().length > 3) { err.textContent = '3 fichiers au maximum.'; return; }
    if (!(await confirmBox(p ? 'Enregistrer les modifications de ce podcast ?' : 'Publier ce podcast ? Tous les membres le verront.', p ? 'Enregistrer' : 'Publier'))) return;
    try {
      const added = picker.files().length ? await uploadContent('podcasts', picker.files()) : [];
      const row = { title: title.value.trim(), host: host.value.trim(), episode_on: day.value || null, link: l || null, body: ed.value, attachments: [...kept.list(), ...added], allow_download: dl.checked, updated_at: new Date().toISOString() };
      if (p) row.id = p.id; else row.created_by = state.userId;
      await api.savePodcast(row); close(); toast(p ? 'Podcast modifié' : 'Podcast publié 🎧'); ctx.rerender();
    } catch (e2) { err.textContent = e2.message; }
  }); } },
    h('div', { class: 'field' }, h('label', { for: 'pf-t' }, 'Titre de l\'épisode'), title),
    h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'pf-h' }, 'Animateur ou invité'), host), h('div', { class: 'field' }, h('label', { for: 'pf-d' }, 'Date de l\'épisode'), day)),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Fichier audio ou vidéo'), kept.node, picker.node,
      h('span', { class: 'hint' }, 'Aucune limite de durée. Pour l\'instant, chaque fichier peut peser jusqu\'à 50 Mo (environ 45 minutes d\'audio). Pour une vidéo plus lourde, mets-la sur YouTube ou Drive et colle le lien ci-dessous.')),
    h('div', { class: 'field' }, h('label', { for: 'pf-l' }, 'Lien (YouTube, Spotify, Drive…)'), link),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Présentation'), ed.node),
    h('label', { class: 'check' }, dl, 'Les membres peuvent télécharger le fichier'),
    err, h('div', { class: 'row end' }, save));
  const close = openModal(p ? 'Modifier le podcast' : 'Publier un podcast', form, { wide: true });
}
