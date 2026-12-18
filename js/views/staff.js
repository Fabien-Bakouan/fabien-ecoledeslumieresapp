import { h, icon, toast, busy, empty, openModal, norm, fmtDateTime, linkify, debounce, fullName } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { attachPicker, uploadAll } from '../attach.js';
import { chatPanel } from '../chat.js';
import { subjectBadge } from './support.js';

/** Onglet « Assistance » de l'administration : demandes des membres, messages privés, accès. */
export async function staffPanel(ctx) {
  const sup = !!state.me.is_super;
  const root = h('div', { class: 'stack' });
  let tickets = await api.staffTickets();
  let filter = sup ? 'all' : 'todo';

  const open = async (t) => {
    const msgs = await api.staffMessages(t.id);
    const chat = chatPanel({
      kind: 'support', uploadPrefix: () => `support/${t.id}/`, canModerate: false,
      load: async () => (await api.staffMessages(t.id)).map((m) => ({ ...m, mine: !m.from_member })),
      senderName: (m) => (m.from_member ? t.member : `${m.sender || 'Équipe'} (équipe)`),
      send: (body, att) => api.staffReply(t.id, body, att), onChanged: () => refreshList(),
    });
    await chat.reload(true);
    const act = async (fn, m) => { try { await fn(); toast(m); close(); refreshList(); } catch (e) { toast(e.message, true); } };
    const bar = h('div', { class: 'row' },
      !t.assigned_to && can('assistance') ? h('button', { class: 'btn sm', type: 'button', onclick: () => act(() => api.takeTicket(t.id), 'Pris en charge : les autres administrateurs ne le voient plus') }, 'Prendre en charge') : null,
      t.assigned_to && (t.mine || sup) ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => act(() => api.releaseTicket(t.id), 'Remis à disposition') }, 'Remettre à disposition') : null,
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => act(() => api.setTicketStatus(t.id, t.status === 'open' ? 'closed' : 'open'), t.status === 'open' ? 'Clôturé' : 'Rouvert') }, t.status === 'open' ? 'Clôturer' : 'Rouvrir'));
    const close = openModal(t.subject, h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, `${t.member} · ${t.handler ? `pris en charge par ${t.handler}` : 'non pris en charge'}${sup && !t.mine ? ' · tu consultes sans que personne ne le sache' : ''}`),
      bar, chat.node), { wide: true });
  };

  const list = h('div', { class: 'stack' });
  const filterSel = h('select', { class: 'filter-sel', 'aria-label': 'Filtrer les demandes' }, [['todo', 'À traiter'], ['mine', 'Pris en charge par moi'], ['all', 'Toutes'], ['closed', 'Clôturées']].map(([v, l]) => h('option', { value: v }, l)));
  filterSel.value = filter;
  filterSel.addEventListener('change', () => { filter = filterSel.value; paintList(); });
  const paintList = () => {
    const f = tickets.filter((t) => filter === 'all' ? true : filter === 'closed' ? t.status === 'closed' : filter === 'mine' ? t.mine : t.status === 'open' && (t.last_from_member || !t.started_by_admin) && !t.assigned_to);
    list.replaceChildren(...(f.length ? f.map((t) => h('button', { type: 'button', class: 'person ticket-row', onclick: () => open(t) }, h('div', { class: 'ico-box' }, icon(t.started_by_admin ? 'send' : 'lifebuoy')),
      h('div', { class: 'info grow' }, h('div', { class: 'nm' }, subjectBadge(t.subject)), h('div', { class: 'sub' }, `${t.member} · ${fmtDateTime(t.last_message_at)}`)),
      h('div', { class: 'pills' }, t.status === 'closed' ? h('span', { class: 'pill' }, 'Clôturé') : t.last_from_member ? h('span', { class: 'pill gold' }, 'Réponse attendue') : null,
        t.handler ? h('span', { class: 'pill' }, t.mine ? 'Moi' : t.handler) : h('span', { class: 'pill ok' }, 'Libre')))) : [empty('Rien ici pour le moment.')]));
  };
  const refreshList = async () => { tickets = await api.staffTickets(); paintList(); };
  paintList();

  const compose = () => {
    api.directory().then((dir) => {
      const people = dir.filter((m) => m.id !== state.userId);
      const sel = new Set();
      const q = h('input', { type: 'search', placeholder: 'Rechercher…', 'aria-label': 'Rechercher un destinataire' });
      const box = h('div', { class: 'checklist' });
      const count = h('span', { class: 'muted small' });
      const draw = () => {
        const nq = norm(q.value);
        box.replaceChildren(...people.filter((m) => !nq || norm(fullName(m)).includes(nq)).map((m) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: sel.has(m.id), onchange: (e) => { e.target.checked ? sel.add(m.id) : sel.delete(m.id); count.textContent = `${sel.size} choisi(s)`; } }), `${fullName(m)}${m.role === 'admin' || m.is_super ? ' (administration)' : ''}`)));
      };
      q.addEventListener('input', debounce(draw, 120)); draw();
      const subject = h('input', { id: 'pm-s', maxlength: 160 }), body = h('textarea', { id: 'pm-b', rows: 5, maxlength: 5000 });
      const picker = attachPicker(); const err = h('p', { class: 'err', role: 'alert' });
      const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
        err.textContent = '';
        if (!sel.size) { err.textContent = 'Choisis au moins un destinataire.'; return; }
        if (!subject.value.trim() || !body.value.trim()) { err.textContent = 'Écris un sujet et un message.'; return; }
        const files = picker.files();
        if (files.length && sel.size > 10) { err.textContent = 'Les pièces jointes sont limitées à 10 destinataires. Pour plus, mets un lien dans le message.'; return; }
        try {
          const ids = await api.adminStartThread([...sel], subject.value.trim(), body.value.trim());
          if (files.length) for (const tid of ids) await api.staffReply(tid, '', await uploadAll(`support/${tid}/`, files));
          close(); toast(`Message envoyé à ${ids.length} personne(s)`); refreshList();
        } catch (e) { err.textContent = e.message; }
      }) }, icon('send'), 'Envoyer');
      const all = h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { people.forEach((m) => sel.add(m.id)); count.textContent = `${sel.size} choisi(s)`; draw(); } }, 'Tout cocher'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { sel.clear(); count.textContent = '0 choisi(s)'; draw(); } }, 'Tout décocher'), count);
      const close = openModal('Message privé à des membres', h('div', { class: 'stack' },
        h('p', { class: 'muted small' }, 'Chaque destinataire reçoit le message séparément et ne voit pas qui l\'a écrit : il lira « L\'équipe de l\'École ». Il peut te répondre en privé.'),
        q, all, box, h('div', { class: 'field' }, h('label', { for: 'pm-s' }, 'Sujet'), subject), h('div', { class: 'field' }, h('label', { for: 'pm-b' }, 'Message'), body), picker.node, err, h('div', { class: 'row end' }, send)), { wide: true });
    }).catch((e) => toast(e.message, true));
  };

  root.append(h('div', { class: 'row between' }, h('div', { class: 'row' }, filterSel), can('messages') ? h('button', { class: 'btn primary', type: 'button', onclick: compose }, icon('plus'), 'Nouveau message privé') : null),
    sup ? h('p', { class: 'hint' }, 'Fondateur : tu vois toutes les demandes et les échanges, sans que ni le membre ni les administrateurs le sachent.') : h('p', { class: 'hint' }, 'Une demande « Libre » est visible par tous les administrateurs ayant accès à l\'assistance. Dès qu\'un d\'eux la prend en charge, les autres ne la voient plus.'), list);

  if (sup || can('assistance_manage')) {
    const admins = await api.assistanceAdmins();
    root.append(h('section', { class: 'stack' }, h('h2', null, 'Qui a accès à l\'assistance ?'),
      h('p', { class: 'muted small' }, 'Les administrateurs cochés peuvent voir et traiter les demandes des membres. Ta décision n\'a aucun effet sur le fondateur.'),
      admins.map((a) => {
        const cb = h('input', { type: 'checkbox', checked: a.assistance, disabled: a.is_super, onchange: async () => {
          try { await api.setAssistanceAccess(a.id, cb.checked); toast(cb.checked ? 'Accès accordé' : 'Accès retiré'); } catch (e) { cb.checked = !cb.checked; toast(e.message, true); }
        } });
        return h('label', { class: 'check card' }, cb, `${fullName(a)}${a.is_super ? ' (fondateur : toujours)' : ''}`);
      })));
  }
  return root;
}
