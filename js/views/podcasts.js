import { h, icon, toast, busy, openModal, confirmBox, fmtDate, fmtShort, norm, safeUrl } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { backButton, pageDesc } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { attachPicker, uploadContent, attachmentsView, keptFiles, kindOf, voicePlayer } from '../attach.js';
import { socialBar } from '../post-social.js';

let query = '', hostFilter = '';
const kinds = (p) => { const k = new Set((p.attachments || []).map((a) => kindOf(a.mime, a.name))); if (p.link) k.add('link'); return k; };

/* Identifiant d'une vidéo YouTube à partir d'un lien (watch, youtu.be, shorts, live, embed). */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}
const fmtDur = (s) => { if (!isFinite(s) || s <= 0) return ''; s = Math.round(s); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; return (hh ? `${hh}:${String(mm).padStart(2, '0')}` : String(mm)) + ':' + String(ss).padStart(2, '0'); };
const mainMedia = (p) => (p.attachments || []).find((a) => !a.expired && a.path && kindOf(a.mime, a.name) === 'video') || (p.attachments || []).find((a) => !a.expired && a.path && kindOf(a.mime, a.name) === 'audio');
const when = (p) => (p.episode_on ? fmtDate(p.episode_on) : fmtShort(p.published_at));

/** Le lecteur d'un podcast, comme sur YouTube : la vidéo elle-même, pas un simple lien. */
export function podcastPlayer(p) {
  const a = mainMedia(p), dl = p.allow_download !== false, yt = youtubeId(p.link);
  if (a && kindOf(a.mime, a.name) === 'video') {
    const v = h('video', { controls: true, playsinline: true, 'webkit-playsinline': true, preload: 'metadata', class: 'pod-video', controlslist: dl ? null : 'nodownload', oncontextmenu: dl ? null : (e) => e.preventDefault() });
    api.fileUrl('content', a.path).then((u) => { v.src = u + '#t=0.5'; }).catch(() => {});
    return h('div', { class: 'pod-player' }, v);
  }
  if (!a && yt) {
    return h('div', { class: 'pod-player yt' }, h('iframe', { class: 'pod-yt', src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1`, title: p.title, loading: 'lazy', allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }));
  }
  if (a) { // audio : une pochette et le lecteur
    return h('div', { class: 'pod-audio' }, h('div', { class: 'pod-cover', 'aria-hidden': 'true' }, icon('headphones'), h('span', { class: 'pod-waves' }, ...Array.from({ length: 18 }, () => h('i')))), voicePlayer('content', a));
  }
  return null;
}

function podcastCard(p, social, ctx, { full = false } = {}) {
  const editor = can('podcasts'), dl = p.allow_download !== false;
  const link = p.link && safeUrl(p.link), yt = youtubeId(p.link), main = mainMedia(p);
  const others = (p.attachments || []).filter((a) => a !== main);
  const bodyTxt = richToText(p.body);
  let body = null;
  if (bodyTxt) { // comme sur YouTube : la description se déroule à la demande
    const box = h('div', { class: 'pod-descbox', hidden: true }, full ? renderRich(p.body) : h('p', { class: 'post-text' }, bodyTxt));
    const btn = h('button', { type: 'button', class: 'pod-more', 'aria-expanded': 'false' }, h('span', null, 'Voir la description'), icon('chevron'));
    btn.onclick = () => { const open = box.hidden; box.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.firstChild.textContent = open ? 'Masquer la description' : 'Voir la description'; };
    body = h('div', { class: 'pod-desc-wrap' }, btn, box);
  }
  const tools = editor ? h('div', { class: 'post-tools' },
    h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Modifier', onclick: () => podcastForm(p, ctx) }, icon('edit')),
    h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Supprimer', onclick: async () => { if (await confirmBox(`Supprimer le podcast « ${p.title} » ?`, 'Supprimer')) { try { await api.deletePodcast(p.id); toast('Podcast supprimé'); if (full) location.hash = '#/podcasts'; else ctx.rerender(); } catch (e) { toast(e.message, true); } } } }, icon('trash'))) : null;
  const card = h('article', { class: 'post pod-card has-media' },
    podcastPlayer(p),
    h('div', { class: 'post-head' },
      h('span', { class: 'pod-badge', 'aria-hidden': 'true' }, icon(kinds(p).has('video') || yt ? 'video' : 'headphones')),
      h('div', { class: 'grow' },
        full ? h('h1', { class: 'pod-title' }, p.title) : h('a', { class: 'pod-title', href: `#/podcasts/${p.id}` }, p.title),
        h('div', { class: 'muted small' }, [p.host, when(p)].filter(Boolean).join(' · '))),
      tools),
    body,
    others.length ? attachmentsView(others, 'content', { download: dl }) : null,
    link && !(yt && !main) ? h('a', { class: 'file-card', href: link, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon(yt ? 'video' : 'link')),
      h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, yt ? 'Regarder sur YouTube' : /spotify|soundcloud|deezer/.test(link) ? 'Écouter le podcast' : 'Ouvrir le lien'), h('div', { class: 'muted small ell' }, link))) : null,
  );
  card.append(socialBar(p, social && social[p.id]));
  return card;
}

/** Podcasts : chaque épisode s'affiche directement avec sa vidéo, ses réactions et ses commentaires. */
export async function podcastsView(ctx) {
  const all = await api.listPodcasts();
  const social = await api.postSocial(all.map((p) => p.id)).catch(() => ({}));
  if (ctx.param) {
    const p = all.find((x) => x.id === ctx.param);
    if (!p) return h('div', { class: 'stack lg' }, backButton('#/podcasts'), h('div', { class: 'empty' }, 'Ce podcast n\'existe plus.'));
    const more = all.filter((x) => x.id !== p.id).slice(0, 6);
    return h('div', { class: 'stack lg pod-page' }, backButton('#/podcasts'), podcastCard(p, social, ctx, { full: true }),
      more.length ? h('section', { class: 'stack' }, h('h2', { class: 'section-label' }, 'Autres épisodes'), podcastShelf(more)) : null);
  }
  const editor = can('podcasts');
  const hosts = [...new Set(all.map((p) => p.host).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const feed = h('div', { class: 'feed pod-feed' });
  const q = h('input', { type: 'search', placeholder: 'Rechercher un épisode…', 'aria-label': 'Rechercher', value: query });
  const hostSel = h('select', { 'aria-label': 'Animateur' }, h('option', { value: '' }, 'Tous les animateurs'), hosts.map((s) => h('option', { value: s, selected: s === hostFilter }, s)));
  const paint = () => {
    const n = norm(query);
    const rows = all.filter((p) => (!hostFilter || p.host === hostFilter) && (!n || norm(`${p.title} ${p.host} ${richToText(p.body)}`).includes(n)));
    feed.replaceChildren(...(rows.length ? rows.map((p) => podcastCard(p, social, ctx)) : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-violet' }, icon('headphones')),
      h('strong', null, all.length ? 'Aucun résultat' : 'Aucun podcast pour l\'instant'),
      h('p', { class: 'muted' }, all.length ? 'Essaie un autre mot.' : 'Les podcasts publiés par l\'équipe apparaîtront ici.'))]));
  };
  let t = null;
  q.addEventListener('input', () => { query = q.value; clearTimeout(t); t = setTimeout(paint, 250); });
  hostSel.onchange = () => { hostFilter = hostSel.value; paint(); };
  paint();
  return h('div', { class: 'stack lg' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Podcasts'), pageDesc('Podcasts', 'Cet espace accueille les podcasts des prédicateurs et enseignants de l\'École des Lumières : des enseignements courts ou de durée moyenne, mis à la disposition des appelés de Dieu pour affermir leur foi et éclairer certaines réalités de leur marche avec le Seigneur.')),
      editor ? h('button', { class: 'btn primary', type: 'button', onclick: () => podcastForm(null, ctx) }, icon('plus'), 'Publier un podcast') : null),
    all.length > 3 ? h('div', { class: 'filters' }, h('div', { class: 'search-box' }, icon('search'), q), hosts.length ? h('div', { class: 'filter-sel' }, hostSel) : null) : null,
    feed);
}

/** Rangée de vignettes (accueil, « Autres épisodes ») : l'image de la vidéo, sa durée, le titre. */
export function podcastShelf(list) {
  return h('div', { class: 'pod-shelf' }, list.map((p) => {
    const a = mainMedia(p), yt = youtubeId(p.link), isVid = a && kindOf(a.mime, a.name) === 'video';
    const dur = h('span', { class: 'pod-dur', hidden: true });
    const thumb = h('span', { class: 'pod-thumb' + (isVid || (!a && yt) ? '' : ' audio') });
    if (isVid) {
      const v = h('video', { muted: true, playsinline: true, 'webkit-playsinline': true, preload: 'metadata', tabindex: '-1', 'aria-hidden': 'true' });
      v.addEventListener('loadedmetadata', () => { const d = fmtDur(v.duration); if (d) { dur.textContent = d; dur.hidden = false; } });
      api.fileUrl('content', a.path).then((u) => { v.src = u + '#t=0.5'; }).catch(() => {});
      thumb.append(v);
    } else if (!a && yt) thumb.append(h('img', { src: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, alt: '', loading: 'lazy' }));
    else thumb.append(icon('headphones'));
    if (a && a.dur) { dur.textContent = fmtDur(a.dur); dur.hidden = false; }
    thumb.append(h('span', { class: 'pod-play', 'aria-hidden': 'true' }, icon('play')), dur);
    return h('a', { class: 'pod-tile', href: `#/podcasts/${p.id}` }, thumb,
      h('strong', { class: 'pod-ttl' }, p.title), h('span', { class: 'muted small ell' }, [p.host, when(p)].filter(Boolean).join(' · ')));
  }));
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
