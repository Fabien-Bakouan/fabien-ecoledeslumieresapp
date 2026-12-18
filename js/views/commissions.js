import { h, icon, toast, confirmBox, empty, fullName, openModal, busy } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead } from '../ui.js';
import { chatPanel } from '../chat.js';

export async function commissionsView(ctx) {
  if (ctx.param) return groupView(ctx, ctx.param);
  const [coms, mine, rows, meta] = await Promise.all([api.listCommissions(), api.myMemberships(state.userId), api.commissionRequests(), api.commissionMeta()]);
  state.commissions = coms; state.myCommissions = mine;
  const M = Object.fromEntries(meta.map((x) => [x.id, x]));
  const grid = h('div', { class: 'stack' });
  coms.forEach((c) => {
    const my = mine.find((m) => m.commission_id === c.id);
    const mem = my && my.status === 'approved', mt = M[c.id] || {};
    const act = h('div', { class: 'row' });
    if (!my && !mt.can_read) act.append(h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
      try { await api.requestJoin(c.id, state.userId); toast('Demande envoyée au responsable'); ctx.rerender(); } catch (e) { toast(e.message, true); } } }, icon('plus'), 'Demander à rejoindre'));
    else if (my && !mem) act.append(h('span', { class: 'pill gold' }, icon('clock'), 'Demande en attente'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => { try { await api.leaveCommission(c.id, state.userId); ctx.rerender(); } catch (e) { toast(e.message, true); } } }, 'Annuler la demande'));
    else {
      act.append(h('a', { class: 'btn primary sm', href: `#/commissions/${c.id}` }, icon('chat'), 'Ouvrir la discussion'));
      if (mem) act.append(h('button', { class: 'btn ghost sm danger', type: 'button', onclick: async () => {
        if (await confirmBox(`Quitter la commission « ${c.name} » ? Tu ne verras plus ses discussions.`, 'Quitter')) { try { await api.leaveCommission(c.id, state.userId); ctx.rerender(); } catch (e) { toast(e.message, true); } } } }, 'Quitter'));
    }
    const pend = rows.filter((r) => r.commission_id === c.id);
    grid.append(h('article', { class: 'card stack' },
      h('div', null, h('h2', null, c.name), h('p', { class: 'muted' }, c.description),
        h('div', { class: 'pills' }, mt.leader ? h('span', { class: 'pill gold' }, icon('shield'), `Responsable : ${mt.leader}`) : null, mt.announce_only ? h('span', { class: 'pill' }, icon('megaphone'), 'Mode annonces') : null)),
      act,
      pend.length ? h('div', { class: 'stack' }, h('div', { class: 'eyebrow' }, `Demandes à examiner (${pend.length})`),
        pend.map((r) => h('div', { class: 'row between card' }, h('strong', null, fullName(r)),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary sm', type: 'button', onclick: async () => { try { await api.decideRequest(c.id, r.user_id, true); toast('Demande approuvée'); ctx.rerender(); } catch (e) { toast(e.message, true); } } }, icon('check'), 'Approuver'),
            h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { try { await api.decideRequest(c.id, r.user_id, false); toast('Demande refusée'); ctx.rerender(); } catch (e) { toast(e.message, true); } } }, icon('x'), 'Refuser'))))) : null));
  });
  return h('div', { class: 'stack lg' }, pageHead('Commissions', 'Chaque commission est un petit groupe d\'échange. Demande à rejoindre : le responsable (ou l\'administration) examine ta demande.'), grid);
}

async function groupView(ctx, cid) {
  const [coms, meta] = await Promise.all([api.listCommissions(), api.commissionMeta()]);
  const c = coms.find((x) => x.id === cid), mt = meta.find((x) => x.id === cid);
  if (!c || !mt || !mt.can_read) return empty('Tu n\'as pas accès à ce groupe. Demande à rejoindre la commission depuis la liste.');
  let announce = mt.announce_only;
  const chat = chatPanel({
    kind: 'group', showSender: true, canModerate: mt.can_manage, canGroupPin: mt.can_manage, uploadPrefix: () => `group/${cid}/`,
    load: async () => { const ms = await api.groupMessages(cid); await api.signedUrls(ms.map((m) => m.sender && m.sender.photo_path)); return ms; },
    send: (body, att) => api.sendGroupMessage(cid, body, att), emptyText: 'Aucun message pour l\'instant. Lance la discussion !',
  });
  const lockNote = () => chat.setLocked(announce && !mt.can_manage ? 'Ce groupe est en mode annonces : seuls les responsables peuvent écrire pour le moment.' : null);
  lockNote();
  const settings = async () => {
    const [people, reqs, dir] = await Promise.all([api.commissionMembers(cid), api.commissionRequests(), mt.can_manage ? api.directory() : []]);
    await api.signedUrls(people.map((p) => p.photo_path));
    const body = h('div', { class: 'stack' });
    const mgr = async (fn, msg) => { try { await fn(); toast(msg); close(); ctx.rerender(); } catch (e) { toast(e.message, true); } };
    if (mt.can_manage) {
      const cb = h('input', { type: 'checkbox', id: 'go', checked: announce });
      cb.addEventListener('change', async () => {
        const v = cb.checked;
        if (!(await confirmBox(v ? 'Passer le groupe en mode annonces ? Les membres ne pourront plus écrire jusqu\'à nouvel ordre.' : 'Autoriser de nouveau tous les membres à écrire ?', 'Confirmer'))) { cb.checked = !v; return; }
        mgr(() => api.setAnnounceOnly(cid, v), v ? 'Mode annonces activé' : 'Tous peuvent écrire');
      });
      body.append(h('label', { class: 'check card' }, cb, h('span', null, h('strong', null, 'Mode annonces seulement'), h('div', { class: 'muted small' }, 'Seuls les responsables écrivent ; les membres lisent.'))));
      if (state.me.is_super || can('commissions')) {
        const sel = h('select', { id: 'g-lead', 'aria-label': 'Responsable du groupe' }, h('option', { value: '' }, '— Aucun responsable —'), dir.map((m) => h('option', { value: m.id }, fullName(m))));
        sel.value = mt.leader_id || '';
        body.append(h('div', { class: 'card stack' }, h('strong', null, 'Responsable de la commission'), sel,
          h('div', { class: 'row end' }, h('button', { class: 'btn primary sm', type: 'button', onclick: async () => { if (await confirmBox('Changer le responsable de cette commission ?', 'Confirmer')) mgr(() => api.setCommissionLeader(cid, sel.value || null), 'Responsable mis à jour'); } }, 'Enregistrer'))));
      }
      const mine = reqs.filter((r) => r.commission_id === cid);
      if (mine.length) body.append(h('div', { class: 'stack' }, h('strong', null, `Demandes (${mine.length})`), mine.map((r) => h('div', { class: 'row between card' }, fullName(r),
        h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: () => mgr(() => api.decideRequest(cid, r.user_id, true), 'Approuvé') }, 'Approuver'), h('button', { class: 'btn sm danger', type: 'button', onclick: () => mgr(() => api.decideRequest(cid, r.user_id, false), 'Refusé') }, 'Refuser'))))));
    }
    body.append(h('div', { class: 'stack' }, h('strong', null, `Membres (${people.length})`), people.length ? people.map((p) => h('div', { class: 'person' }, avatar(p), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(p)), p.leader ? h('div', { class: 'sub' }, 'Responsable') : null),
      mt.can_manage && p.id !== state.userId ? h('button', { class: 'btn sm ghost danger', type: 'button', onclick: async () => { if (await confirmBox(`Retirer ${fullName(p)} de la commission ?`, 'Retirer')) mgr(() => api.removeCommissionMember(cid, p.id), 'Membre retiré'); } }, 'Retirer') : null)) : [empty('Aucun membre.')]));
    const close = openModal(mt.can_manage ? `Paramètres · ${c.name}` : `Membres · ${c.name}`, body, { wide: true });
  };
  await chat.reload(true);
  return h('div', { class: 'stack' }, h('div', { class: 'chat-head card' }, h('div', { class: 'row' }, h('a', { class: 'icon-btn', href: '#/commissions', 'aria-label': 'Retour aux commissions' }, icon('up')), h('div', null, h('h2', null, c.name), mt.leader ? h('div', { class: 'muted small' }, `Responsable : ${mt.leader}`) : null)),
    h('button', { class: 'btn sm', type: 'button', onclick: settings }, icon(mt.can_manage ? 'gear' : 'users'), mt.can_manage ? 'Paramètres' : 'Membres')),
    announce ? h('p', { class: 'hint' }, icon('megaphone'), ' Mode annonces : seuls les responsables écrivent pour le moment.') : null, chat.node);
}
