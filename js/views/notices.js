import { LOGO_SMALL } from '../config.js';
import { h, icon, toast, busy, openModal, confirmBox, empty, fmtDateTime, fullName, norm, debounce, safeUrl } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { attachPicker, uploadContent, attachmentsView, startVoiceRecorder } from '../attach.js';
import { pickVerse } from './daily.js';

const ACT = { post: ['image', 't-green'], announcement: ['megaphone', 't-coral'], meeting: ['calendar', 't-blue'], teaching: ['video', 't-violet'],
  song: ['mic', 't-teal'], verse: ['book', 't-gold'], meditation: ['sun', 't-gold'] };

/* Invitation à activer les notifications du téléphone, tant que ce n'est pas fait sur cet appareil. */
function pushHint() {
  if ('Notification' in window && Notification.permission === 'granted') return null;
  return h('a', { class: 'card push-hint', href: '#/installer' }, h('span', { class: 'act-ico t-blue' }, icon('bell')),
    h('span', { class: 'grow' }, h('strong', null, 'Reçois ces nouveautés sur ton téléphone'), h('span', { class: 'muted small' }, 'Installe l\'application et active les notifications.')), icon('chevron'));
}

/** Notifications : messages de l'administration (sans réponse possible) et avis du site. */
const NOTIF_LINK = { meditation: '#/meditations', mgroup: '#/groupes', admin: '#/admin', moderation: '#/admin', admin_com: '#/commissions', admin_gift: '#/dons', post: '#/posts' };
const NOTIF_ICON = { moderation: 'shield', meditation: 'feather', mgroup: 'users', admin: 'shield', admin_com: 'users', admin_gift: 'heart' };

export async function noticesView(ctx) {
  const [list, reads, sys, acts, seenAt] = await Promise.all([api.listBroadcasts(), api.myBroadcastReads(), api.myNotifications().catch(() => []),
    api.listActivity().catch(() => []), api.activitySeenAt().catch(() => null)]);
  const seen = seenAt ? new Date(seenAt) : new Date(0);
  const newActs = acts.filter((a) => new Date(a.created_at) > seen && a.actor !== state.userId);

  const read = new Set(reads.map((r) => r.broadcast_id));
  const mine = list.filter((b) => b.recipients === null || (b.recipients || []).includes(state.userId) || b.sender_id === state.userId);
  const unseen = mine.filter((b) => !read.has(b.id) && b.sender_id !== state.userId).map((b) => b.id);

  const sysUnread = sys.filter((n) => !n.read_at);
  // Tout marquer comme vu côté base (même ce qui n'est pas dans les listes affichées), puis effacer le compteur de la cloche.
  state.counters = { ...(state.counters || {}), notifs: 0, broadcasts: 0, activity: 0 };
  api.markAllNoticesSeen().catch(async () => {
    await Promise.all([newActs.length && api.markActivitySeen(), unseen.length && api.markBroadcastsRead(unseen, state.userId), sysUnread.length && api.markNotificationsRead()].filter(Boolean)).catch(() => {});
  }).finally(() => ctx.refreshCounters && ctx.refreshCounters());
  const sender = can('broadcast');

  const card = (b) => {
    const isNew = unseen.includes(b.id);
    const link = b.link && safeUrl(b.link);
    const to = b.recipients === null ? 'Tous les membres' : `${(b.recipients || []).length} destinataire${(b.recipients || []).length > 1 ? 's' : ''}`;
    return h('article', { class: 'notice' + (isNew ? ' new' : '') },
      h('header', { class: 'notice-head' }, h('img', { class: 'post-avatar', src: LOGO_SMALL, alt: '' }),
        h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'École des Lumières'), h('div', { class: 'muted small' }, fmtDateTime(b.created_at), sender ? ` · ${to}` : '')),
        isNew ? h('span', { class: 'pill ok xs' }, 'Nouveau') : null,
        sender ? h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Supprimer cette notification', onclick: async () => {
          if (await confirmBox('Supprimer cette notification pour tous ses destinataires ?', 'Supprimer')) { try { await api.deleteBroadcast(b.id); ctx.rerender(); } catch (e) { toast(e.message, true); } }
        } }, icon('trash')) : null),
      h('h3', null, b.title),
      b.body ? renderRich(b.body) : null,
      b.verse_text ? h('blockquote', { class: 'notice-verse' }, `«\u00a0${b.verse_text}\u00a0»`, b.verse_ref ? h('cite', null, b.verse_ref) : null) : null,
      attachmentsView(b.attachments, 'content', { large: true, download: b.allow_download !== false }),
      link ? h('a', { class: 'file-card', href: link, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'file-ico link' }, icon('link')), h('div', { class: 'grow ell strong' }, link.replace(/^https:\/\//, '')), icon('external')) : null,
      h('p', { class: 'notice-noreply' }, icon('lock'), 'Message d\'information : pas de réponse possible.'));
  };

  return h('div', { class: 'stack lg' },
    pageHead('Notifications', 'Les messages de l\'École pour toi : paroles, nouvelles, documents.',
      sender ? h('button', { class: 'btn primary', type: 'button', onclick: () => composeBroadcast(ctx) }, icon('send'), 'Envoyer une notification') : null),
    sysUnread.length ? h('div', { class: 'notif-stack' }, sysUnread.map((n) => { const href = NOTIF_LINK[n.kind] || null; return h(href ? 'a' : 'div', { class: 'notif' + ((n.kind || '').startsWith('admin') ? ' notif-admin' : ''), href }, h('span', { class: 'notif-ico' }, icon(NOTIF_ICON[n.kind] || 'bell')), h('span', null, n.body)); })) : null,
    pushHint(),
    acts.length ? h('section', { class: 'stack sm' }, h('h2', { class: 'section-title' }, 'Nouveautés'),
      h('div', { class: 'act-list' }, acts.slice(0, 25).map((a) => {
        const [ic, tone] = ACT[a.kind] || ['bell', 't-gold'];
        const isNew = newActs.includes(a);
        return h('a', { class: 'act' + (isNew ? ' new' : ''), href: /^#\/[\w\/-]*$/.test(a.url || '') ? a.url : '#/accueil' },
          h('span', { class: `act-ico ${tone}` }, icon(ic)),
          h('span', { class: 'grow' }, h('span', { class: 'act-title' }, a.title), a.body ? h('span', { class: 'act-body' }, a.body) : null,
            h('span', { class: 'act-when' }, fmtDateTime(a.created_at))),
          isNew ? h('span', { class: 'pill ok xs' }, 'Nouveau') : icon('chevron'));
      }))) : null,
    mine.length ? h('h2', { class: 'section-title' }, 'Messages de l\'École') : null,
    mine.length ? h('div', { class: 'feed' }, mine.map(card)) : acts.length ? null : h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-gold' }, icon('bell')), h('strong', null, 'Aucune notification pour l\'instant'), h('p', { class: 'muted' }, 'Les messages de l\'École apparaîtront ici.')));
}

function composeBroadcast(ctx) {
  api.directory().then((dir) => {
    const people = dir.filter((m) => m.id !== state.userId);
    const sel = new Set();
    let toAll = true;
    const seg = h('div', { class: 'seg' });
    const pickBox = h('div', { class: 'stack sm', hidden: true });
    const setTo = (all) => { toAll = all; pickBox.hidden = all; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.v === 'all') === all))); };
    [['all', 'Tous les membres'], ['some', 'Choisir des personnes']].forEach(([v, l]) => seg.append(h('button', { type: 'button', dataset: { v }, onclick: () => setTo(v === 'all') }, l)));
    const q = h('input', { type: 'search', placeholder: 'Rechercher…', 'aria-label': 'Rechercher un destinataire' });
    const box = h('div', { class: 'checklist' }), count = h('span', { class: 'muted small' }, '0 choisi');
    const draw = () => { const nq = norm(q.value); box.replaceChildren(...people.filter((m) => !nq || norm(fullName(m)).includes(nq)).map((m) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: sel.has(m.id), onchange: (e) => { e.target.checked ? sel.add(m.id) : sel.delete(m.id); count.textContent = `${sel.size} choisi${sel.size > 1 ? 's' : ''}`; } }), fullName(m)))); };
    q.addEventListener('input', debounce(draw, 120)); draw();
    pickBox.append(q, box, count);

    const title = h('input', { id: 'bc-t', maxlength: 200, placeholder: 'Ex. Une parole pour ta semaine' });
    const ed = richEditor('', { placeholder: 'Ton message (facultatif)…', onVerse: (ins) => pickVerse(ins) });
    let verse = null;
    const verseBox = h('div', { class: 'stack sm' });
    const paintVerse = () => verseBox.replaceChildren(verse ? h('blockquote', { class: 'notice-verse' }, `« ${verse.text} »`, h('cite', null, verse.ref), h('button', { type: 'button', class: 'btn xs ghost', onclick: () => { verse = null; paintVerse(); } }, 'Retirer'))
      : h('button', { class: 'btn sm', type: 'button', onclick: () => pickVerse((v) => { verse = v; paintVerse(); }) }, icon('book'), 'Joindre un verset'));
    paintVerse();
    const link = h('input', { id: 'bc-l', type: 'url', placeholder: 'https://… (facultatif)' });
    const picker = attachPicker({ big: true });
    let recording = null;
    const rec = h('button', { class: 'btn sm', type: 'button', onclick: async () => {
      if (recording) { const f = await recording.stop(); recording = null; picker.add(f); rec.replaceChildren(icon('mic'), 'Enregistrer un audio'); toast('Audio ajouté'); return; }
      try { recording = await startVoiceRecorder(); rec.replaceChildren(icon('stop'), 'Terminer l\'enregistrement'); } catch (e) { toast(e.message, true); }
    } }, icon('mic'), 'Enregistrer un audio');
    const dl = h('input', { type: 'checkbox', id: 'bc-dl', checked: true });
    const err = h('p', { class: 'err', role: 'alert' });
    const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
      err.textContent = '';
      if (!title.value.trim()) { err.textContent = 'Donne un titre à la notification.'; return; }
      if (!toAll && !sel.size) { err.textContent = 'Choisis au moins une personne.'; return; }
      const l = link.value.trim(); if (l && !safeUrl(l)) { err.textContent = 'Le lien doit commencer par https://'; return; }
      const body = ed.value;
      if (!richToText(body).trim() && !verse && !picker.files().length && !l) { err.textContent = 'Ajoute un message, un verset, un fichier ou un lien.'; return; }
      if (!(await confirmBox(toAll ? 'Envoyer cette notification à tous les membres ?' : `Envoyer cette notification à ${sel.size} personne${sel.size > 1 ? 's' : ''} ?`, 'Envoyer'))) return;
      try {
        const att = picker.files().length ? await uploadContent('notif', picker.files()) : [];
        await api.sendBroadcast({ sender_id: state.userId, title: title.value.trim(), body, verse_ref: verse ? verse.ref : '', verse_text: verse ? verse.text : '', link: l || null, attachments: att, allow_download: dl.checked, recipients: toAll ? null : [...sel] });
        close(); toast(toAll ? 'Notification envoyée à tous les membres' : `Notification envoyée à ${sel.size} personne${sel.size > 1 ? 's' : ''}`); ctx.rerender();
      } catch (e) { err.textContent = e.message; }
    }) }, icon('send'), 'Envoyer');
    setTo(true);
    const close = openModal('Envoyer une notification', h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'Les membres la reçoivent dans « Notifications ». Ils ne peuvent pas y répondre.'),
      h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Destinataires'), seg, pickBox),
      h('div', { class: 'field' }, h('label', { for: 'bc-t' }, 'Titre'), title), ed.node, verseBox,
      h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Audio, vidéo, image, PDF, Word, Excel…'), h('div', { class: 'row' }, rec), picker.node),
      h('div', { class: 'field' }, h('label', { for: 'bc-l' }, 'Lien'), link),
      h('label', { class: 'check' }, dl, 'Les membres peuvent télécharger les fichiers'), err, h('div', { class: 'row end' }, send)), { wide: true });
  }).catch((e) => toast(e.message, true));
}
