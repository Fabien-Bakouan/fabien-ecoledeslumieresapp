import { h, icon, toast, busy, empty, fmtDateTime, linkify } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { attachPicker, uploadAll } from '../attach.js';
import { chatPanel } from '../chat.js';

export async function supportView(ctx) {
  if (ctx.param) return threadView(ctx, ctx.param);
  const tickets = await api.myTickets();
  const subj = h('input', { id: 'as-s', maxlength: 160, placeholder: 'Sujet (ex. Je n\'arrive pas à rejoindre la réunion)' });
  const body = h('textarea', { id: 'as-b', rows: 5, maxlength: 5000, placeholder: 'Explique-nous ta situation…' });
  const picker = attachPicker();
  const err = h('p', { class: 'err', role: 'alert' });
  const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
    err.textContent = '';
    if (!subj.value.trim() || !body.value.trim()) { err.textContent = 'Écris un sujet et un message.'; return; }
    try {
      const tid = await api.openTicket(subj.value.trim(), body.value.trim());
      const files = picker.files();
      if (files.length) { try { await api.memberReply(tid, '', await uploadAll(`support/${tid}/`, files)); } catch (e) { toast('Demande envoyée, mais les pièces jointes n\'ont pas pu partir : ' + e.message, true); } }
      toast('Demande envoyée'); location.hash = `#/assistance/${tid}`;
    } catch (e) { err.textContent = e.message; }
  }) }, icon('send'), 'Envoyer à l\'équipe');
  return h('div', { class: 'stack lg' }, pageHead('Assistance', 'Écris en privé à l\'équipe de l\'École pour une question, un besoin ou un souci. Seuls les responsables chargés de l\'assistance (et le fondateur) peuvent lire ta demande.'),
    h('div', { class: 'card stack' }, h('strong', null, 'Nouvelle demande'),
      h('div', { class: 'field' }, h('label', { for: 'as-s' }, 'Sujet'), subj), h('div', { class: 'field' }, h('label', { for: 'as-b' }, 'Message'), body), picker.node, err, h('div', { class: 'row end' }, send)),
    h('section', { class: 'stack' }, h('h2', null, 'Mes échanges'),
      tickets.length ? tickets.map((t) => h('a', { class: 'person', href: `#/assistance/${t.id}` }, h('div', { class: 'ico-box' }, icon(t.from_team ? 'bell' : 'lifebuoy')),
        h('div', { class: 'info grow' }, h('div', { class: 'nm' }, t.subject), h('div', { class: 'sub' }, `${t.from_team ? 'Message de l\'équipe · ' : ''}${fmtDateTime(t.last_message_at)}${t.status === 'closed' ? ' · clôturé' : ''}`)),
        t.unread ? h('span', { class: 'count' }, 'Nouveau') : null)) : [empty('Aucun échange pour le moment.')]));
}

async function threadView(ctx, tid) {
  const tickets = await api.myTickets();
  const t = tickets.find((x) => x.id === tid);
  if (!t) return empty('Échange introuvable.');
  const chat = chatPanel({
    kind: 'support', uploadPrefix: () => `support/${tid}/`, senderName: () => 'L\'équipe de l\'École',
    load: async () => { const ms = await api.ticketMessages(tid); api.markTicketRead(tid).then(() => ctx.refreshCounters && ctx.refreshCounters()); return ms; },
    send: (body, att) => api.memberReply(tid, body, att),
  });
  await chat.reload(true);
  return h('div', { class: 'stack' }, h('div', { class: 'row' }, h('a', { class: 'icon-btn', href: '#/assistance', 'aria-label': 'Retour' }, icon('up')), h('h2', null, t.subject)), chat.node);
}
