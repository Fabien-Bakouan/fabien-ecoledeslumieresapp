import { h, icon, toast, busy, empty } from '../util.js';
import * as api from '../api.js';
import { state } from '../state.js';
import { pageHead, chatScreen } from '../ui.js';
import { attachPicker, uploadAll } from '../attach.js';
import { chatPanel } from '../chat.js';
import { shortWhen } from './network.js';

/* Sujets proposés : la personne choisit d'un geste, sans chercher ses mots. */
const TOPICS = [
  ['priere', '🙏', 'Prière et accompagnement', 'Un fardeau à porter ensemble'],
  ['question', '💬', 'Une question', 'Sur l\'École ou la plateforme'],
  ['reunion', '📅', 'Les réunions', 'Rejoindre, horaires, lien'],
  ['technique', '🛠️', 'Un souci technique', 'Connexion, compte, bug'],
  ['idee', '💡', 'Une idée, une suggestion', 'Pour faire grandir l\'École'],
  ['autre', '✍️', 'Autre chose', 'Écris ton propre sujet'],
];
const topicOf = (subject) => TOPICS.find(([, , l]) => String(subject || '').startsWith(l));

export function subjectBadge(subject) {
  const t = topicOf(subject);
  const rest = t ? String(subject).slice(t[2].length).replace(/^\s*[·:–-]\s*/, '') : subject;
  return h('span', { class: 'subject' }, h('span', { class: 'subject-emoji', 'aria-hidden': 'true' }, t ? t[1] : '✉️'),
    h('span', { class: 'subject-txt' }, h('span', { class: 'subject-topic' }, t ? t[2] : 'Demande'), rest ? h('span', { class: 'subject-detail ell' }, rest) : null));
}

export async function supportView(ctx) {
  if (ctx.param) return threadView(ctx, ctx.param);
  const tickets = await api.myTickets();
  let topic = null;
  const detail = h('input', { id: 'as-s', maxlength: 120, placeholder: 'En quelques mots (facultatif)' });
  const detailLbl = h('label', { for: 'as-s' }, 'Précise si tu veux');
  const body = h('textarea', { id: 'as-b', rows: 5, maxlength: 5000, placeholder: 'Écris librement, comme à un frère ou une sœur de confiance. Rien ne sera partagé.' });
  const picker = attachPicker({ big: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const grid = h('div', { class: 'topics', role: 'radiogroup', 'aria-label': 'De quoi veux-tu nous parler ?' });
  const form = h('div', { class: 'support-form stack', hidden: true });
  const pick = (k) => {
    topic = TOPICS.find((t) => t[0] === k);
    grid.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.k === k)));
    detailLbl.textContent = k === 'autre' ? 'Ton sujet' : 'Précise si tu veux';
    detail.placeholder = k === 'autre' ? 'Ex. Je voudrais parler à quelqu\'un' : 'En quelques mots (facultatif)';
    form.hidden = false; setTimeout(() => body.focus(), 50);
  };
  TOPICS.forEach(([k, e, l, s]) => grid.append(h('button', { type: 'button', class: 'topic', role: 'radio', 'aria-checked': 'false', dataset: { k }, onclick: () => pick(k) },
    h('span', { class: 'topic-emoji', 'aria-hidden': 'true' }, e), h('span', { class: 'topic-txt' }, h('strong', null, l), h('span', null, s)))));
  const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
    err.textContent = '';
    if (!topic) { err.textContent = 'Choisis d\'abord un sujet ci-dessus.'; return; }
    const d = detail.value.trim();
    if (topic[0] === 'autre' && !d) { err.textContent = 'Écris ton sujet en quelques mots.'; return; }
    if (!body.value.trim()) { err.textContent = 'Écris-nous quelques mots.'; return; }
    const subject = topic[0] === 'autre' ? `${topic[2]} · ${d}` : d ? `${topic[2]} · ${d}` : topic[2];
    try {
      const tid = await api.openTicket(subject.slice(0, 160), body.value.trim());
      const files = picker.files();
      if (files.length) { try { await api.memberReply(tid, '', await uploadAll(`support/${tid}/`, files)); } catch (e) { toast('Message envoyé, mais les pièces jointes n\'ont pas pu partir : ' + e.message, true); } }
      toast('Message bien reçu. L\'équipe te répond ici 🤍'); location.hash = `#/assistance/${tid}`;
    } catch (e) { err.textContent = e.message; }
  }) }, icon('send'), 'Envoyer à l\'équipe');
  form.append(h('div', { class: 'field' }, detailLbl, detail), h('div', { class: 'field' }, h('label', { for: 'as-b' }, 'Ton message'), body), picker.node, err, h('div', { class: 'row end' }, send));
  const who = state.me.prenoms ? state.me.prenoms.split(' ')[0] : '';

  return h('div', { class: 'stack lg support' },
    h('section', { class: 'support-hero' },
      h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, 'Assistance'), h('h1', null, `Nous sommes là pour toi${who ? ', ' + who : ''}`),
        h('p', null, 'Une question, un besoin, un fardeau ? Écris-nous en toute confiance. Une personne de l\'équipe te lira et te répondra avec bienveillance.')),
      h('ul', { class: 'trust' },
        h('li', null, icon('lock'), h('span', null, h('strong', null, 'Confidentiel'), ' Seule l\'équipe d\'assistance te lit.')),
        h('li', null, icon('heart'), h('span', null, h('strong', null, 'Sans jugement'), ' Tu peux tout dire, simplement.')),
        h('li', null, icon('chat'), h('span', null, h('strong', null, 'Une vraie réponse'), ' Ici même, comme une discussion.')))),
    h('section', { class: 'card stack' }, h('h2', null, 'De quoi veux-tu nous parler ?'), grid, form),
    h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, 'Mes échanges avec l\'équipe'),
      tickets.length ? h('div', { class: 'conv-list' }, tickets.map((t) => h('a', { class: 'conv ticket' + (t.unread ? ' unread' : ''), href: `#/assistance/${t.id}` },
        h('span', { class: 'avatar sm t-teal ticket-ico' }, icon(t.from_team ? 'bell' : 'lifebuoy')),
        h('div', { class: 'conv-mid' }, h('div', { class: 'conv-top' }, subjectBadge(t.subject), h('span', { class: 'conv-time' }, shortWhen(t.last_message_at))),
          h('div', { class: 'conv-bottom' }, h('span', { class: 'conv-sub ell' }, t.unread ? h('strong', { class: 'new-msg' }, 'Nouvelle réponse de l\'équipe') : t.from_team ? 'Message de l\'équipe' : t.status === 'closed' ? 'Échange clôturé' : 'En cours'),
            t.unread ? h('span', { class: 'unread-badge' }, '1') : null))))) : empty('Aucun échange pour le moment. Choisis un sujet ci-dessus pour commencer.')));
}

async function threadView(ctx, tid) {
  const tickets = await api.myTickets();
  const t = tickets.find((x) => x.id === tid);
  if (!t) return empty('Échange introuvable.');
  const chat = chatPanel({
    kind: 'support', uploadPrefix: () => `support/${tid}/`, senderName: () => 'L\'équipe de l\'École',
    load: async () => { const ms = await api.ticketMessages(tid); api.markTicketRead(tid).then(() => ctx.refreshCounters && ctx.refreshCounters()); return ms; },
    send: (body, att) => api.memberReply(tid, body, att), emptyText: 'Écris ton message : l\'équipe te répondra ici.',
  });
  await chat.reload(true);
  return chatScreen({ back: '#/assistance', tone: 'support', lead: h('span', { class: 'avatar sm t-teal' }, icon('lifebuoy')), title: subjectBadge(t.subject),
    sub: t.status === 'closed' ? 'Échange clôturé · tu peux encore écrire pour le rouvrir' : 'L\'équipe de l\'École te répond ici, en privé', chat: chat.node }).node;
}
