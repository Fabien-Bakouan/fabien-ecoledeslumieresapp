import { h, icon, toast, confirmBox, empty, fullName, openModal, busy } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead, chatScreen, groupAvatar } from '../ui.js';
import { chatPanel } from '../chat.js';
import { backgroundButton } from '../chat-bg.js';
import { holdMenu } from './network.js';

export async function commissionsView(ctx) {
  if (ctx.param) return groupView(ctx, ctx.param);
  const [coms, mine, rows, meta, pinList] = await Promise.all([api.listCommissions(), api.myMemberships(state.userId), api.commissionRequests(), api.commissionMeta(), api.listPins('group').catch(() => [])]);
  const pins = new Map(pinList.map((x) => [x.target, x.pinned_at]));
  const togglePin = (c) => run(() => api.setListPin('group', c.id, !pins.has(c.id)), pins.has(c.id) ? 'Commission désépinglée' : 'Commission épinglée en haut');
  state.commissions = coms; state.myCommissions = mine;
  const M = Object.fromEntries(meta.map((x) => [x.id, x]));
  const run = async (fn, msg) => { try { await fn(); if (msg) toast(msg); ctx.rerender(); } catch (e) { toast(e.message, true); } };
  const joined = [], others = [];
  coms.forEach((c) => {
    const my = mine.find((m) => m.commission_id === c.id), mt = M[c.id] || {};
    const mem = my && my.status === 'approved';
    const pend = rows.filter((r) => r.commission_id === c.id);
    const open = mem || mt.can_read;
    let right;
    if (open) right = pend.length ? h('span', { class: 'unread-badge warn', title: 'Demandes à examiner' }, pend.length) : h('span', { class: 'conv-go' }, icon('chevron'));
    else if (my && !mem) right = h('span', { class: 'pill gold xs' }, icon('clock'), 'En attente');
    else right = h('button', { class: 'btn xs primary', type: 'button', onclick: (e) => { e.preventDefault(); run(() => api.requestJoin(c.id, state.userId), 'Demande envoyée au responsable 🙏'); } }, 'Rejoindre');
    const sub = [mt.leader ? `Responsable : ${mt.leader}` : null, mt.announce_only ? 'Mode annonces' : null].filter(Boolean).join(' · ');
    const pinned = mem && pins.has(c.id);
    const rowEl = h(open ? 'a' : 'div', { class: 'conv group' + (open ? '' : ' locked') + (pinned ? ' pinned' : ''), href: open ? `#/commissions/${c.id}` : null },
      groupAvatar(c.name),
      h('div', { class: 'conv-mid' },
        h('div', { class: 'conv-top' }, h('span', { class: 'conv-name ell' }, c.name), pinned ? h('span', { class: 'conv-pin', title: 'Épinglée', 'aria-label': 'Épinglée' }, icon('pin')) : null, open ? h('span', { class: 'conv-time' }, mem ? 'Membre' : 'Accès admin') : null),
        h('div', { class: 'conv-desc' }, c.description || ''),
        sub ? h('div', { class: 'conv-meta' }, sub) : null),
      h('div', { class: 'conv-right' }, right));
    const block = h('div', { class: 'conv-block' }, rowEl,
      my && !mem ? h('div', { class: 'conv-extra' }, h('button', { class: 'btn xs ghost', type: 'button', onclick: async () => { if (await confirmBox('Annuler ta demande pour rejoindre cette commission ?', 'Annuler la demande')) run(() => api.leaveCommission(c.id, state.userId), 'Demande annulée'); } }, 'Annuler ma demande')) : null,
      pend.length ? h('div', { class: 'conv-extra requests' }, h('div', { class: 'section-label' }, `Demandes à examiner (${pend.length})`),
        pend.map((r) => h('div', { class: 'req-row' }, h('span', { class: 'grow ell' }, fullName(r)),
          h('button', { class: 'btn xs primary', type: 'button', onclick: () => run(() => api.decideRequest(c.id, r.user_id, true), 'Demande approuvée') }, icon('check'), 'Accepter'),
          h('button', { class: 'btn xs ghost danger', type: 'button', onclick: () => run(() => api.decideRequest(c.id, r.user_id, false), 'Demande refusée') }, 'Refuser')))) : null);
    if (mem) holdMenu(rowEl, () => [[pins.has(c.id) ? 'Désépingler' : 'Épingler en haut', 'pin', () => togglePin(c)]]);
    block.dataset.pin = pinned ? pins.get(c.id) : '';
    (mem || (my && !mem) ? joined : others).push(block);
  });
  joined.sort((a, b) => (b.dataset.pin ? 1 : 0) - (a.dataset.pin ? 1 : 0) || (b.dataset.pin || '').localeCompare(a.dataset.pin || ''));
  return h('div', { class: 'stack lg' }, pageHead('Commissions', 'Chaque commission est une petite famille au service de l\'École. Rejoins celle où ton cœur te porte : le responsable t\'accueillera.'),
    joined.length ? h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, 'Mes groupes'), h('div', { class: 'conv-list' }, joined), h('p', { class: 'muted small conv-hint' }, 'Astuce : appuie longuement sur une commission pour l\'épingler en haut.')) : null,
    others.length ? h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, joined.length ? 'Découvrir les autres commissions' : 'Toutes les commissions'), h('div', { class: 'conv-list' }, others)) : null);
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
    if (state.me.is_super || can('commissions')) {
      const memberNow = people.some((p) => p.id === state.userId);
      const me = h('input', { type: 'checkbox', checked: memberNow });
      me.addEventListener('change', async () => {
        const v = me.checked;
        if (!(await confirmBox(v ? 'T\'afficher comme membre de cette commission ? Tu seras compté et visible dans la liste des membres.' : 'Ne plus t\'afficher comme membre ? Tu gardes ton accès, mais tu ne seras plus compté ni visible dans la liste.', 'Confirmer'))) { me.checked = !v; return; }
        mgr(() => api.setSelfCommissionMember(cid, v), v ? 'Tu apparais maintenant comme membre' : 'Tu n\'apparais plus comme membre');
      });
      body.append(h('label', { class: 'check card' }, me, h('span', null, h('strong', null, 'M\'afficher comme membre'), h('div', { class: 'muted small' }, 'Tu as accès à toutes les commissions. Coche pour être compté et visible dans la liste des membres de celle-ci.'))));
    }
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
    const top = !!(state.me.is_super || can('commissions'));
    const lead = !!(mt.can_lead || top);
    body.append(h('div', { class: 'stack' }, h('strong', null, `Membres (${people.length})`), people.length ? people.map((p) => {
      const role = p.leader ? 'Responsable' : p.sub ? 'Sous-responsable' : null;
      // Le responsable n'est retiré que par le Fondateur ; un sous-responsable seulement par le responsable ou le Fondateur.
      const canRemove = mt.can_manage && p.id !== state.userId && (p.leader ? top : p.sub ? lead : true);
      const subBtn = lead && !p.leader && p.id !== state.userId ? h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
        if (await confirmBox(p.sub ? `Révoquer ${fullName(p)} comme sous-responsable ? Il restera membre de la commission.` : `Nommer ${fullName(p)} sous-responsable ? Il pourra gérer la commission avec le responsable, sans pouvoir retirer le responsable ni les autres sous-responsables.`, p.sub ? 'Révoquer' : 'Nommer'))
          mgr(() => api.setCommissionSub(cid, p.id, !p.sub), p.sub ? 'N\'est plus sous-responsable' : 'Est maintenant sous-responsable');
      } }, p.sub ? 'Révoquer sous-responsable' : 'Nommer sous-responsable') : null;
      return h('div', { class: 'person' }, avatar(p), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(p)), role ? h('div', { class: 'sub' }, role) : null),
        subBtn || canRemove ? h('div', { class: 'row wrap end' }, subBtn,
          canRemove ? h('button', { class: 'btn sm ghost danger', type: 'button', onclick: async () => { if (await confirmBox(`Retirer ${fullName(p)} de la commission ?`, 'Retirer')) mgr(() => api.removeCommissionMember(cid, p.id), 'Membre retiré'); } }, 'Retirer') : null) : null);
    }) : [empty('Aucun membre.')]));
    if (mt.can_manage) body.append(h('p', { class: 'muted small' }, lead
      ? 'Le responsable peut nommer un ou plusieurs sous-responsables parmi les membres, et révoquer leurs droits. Le Fondateur a le dernier mot sur le responsable et les sous-responsables.'
      : 'Tu es sous-responsable : tu gères la commission avec le responsable. Seul le responsable ou le Fondateur peut retirer un sous-responsable ; seul le Fondateur peut retirer le responsable.'));
    const close = openModal(mt.can_manage ? `Paramètres · ${c.name}` : `Membres · ${c.name}`, body, { wide: true });
  };
  await chat.reload(true);
  const scr = chatScreen({ back: '#/commissions', lead: groupAvatar(c.name, 'sm'), title: c.name, chat: chat.node,
    sub: [mt.leader ? `Responsable : ${mt.leader}` : null, 'Touche ⚙ pour voir les membres'].filter(Boolean).join(' · '),
    notice: announce ? 'Mode annonces : seuls les responsables écrivent pour le moment.' : null,
    actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Favoris, médias et liens', title: 'Favoris, médias et liens', onclick: () => chat.openInfo() }, icon('star')), backgroundButton({ kind: 'group', target: cid, apply: chat.setBackground }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': mt.can_manage ? 'Paramètres du groupe' : 'Membres du groupe', title: mt.can_manage ? 'Paramètres' : 'Membres', onclick: settings }, icon(mt.can_manage ? 'gear' : 'users'))] });
  commissionMembersCount(cid).then((n) => n && scr.setSub([`${n} membre${n > 1 ? 's' : ''}`, mt.leader ? `Responsable : ${mt.leader}` : null].filter(Boolean).join(' · ')));
  return scr.node;
}
const commissionMembersCount = async (cid) => { try { return (await api.commissionMembers(cid)).length; } catch { return 0; } };
