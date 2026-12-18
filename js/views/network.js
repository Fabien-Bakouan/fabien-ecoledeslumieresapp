import { h, icon, toast, busy, empty, confirmBox, fullName, fmtDateTime, linkify } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead } from '../ui.js';
import { chatPanel } from '../chat.js';

const pairKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
const alive = (node) => document.body.contains(node);

export async function networkView(ctx) {
  const id = ctx.param;
  if (id) return chatView(ctx, id);
  const [people, notifs] = await Promise.all([api.getNetwork(), api.myNotifications()]);
  await api.signedUrls(people.map((p) => p.photo_path));
  const unreadN = notifs.filter((n) => !n.read_at);
  if (unreadN.length) api.markNotificationsRead().then(() => ctx.refreshCounters && ctx.refreshCounters());
  const incoming = people.filter((p) => p.state === 'incoming');
  const mine = people.filter((p) => p.state === 'network').sort((a, b) => (b.last_at || '').localeCompare(a.last_at || '') || a.nom.localeCompare(b.nom, 'fr'));
  const others = people.filter((p) => !['incoming', 'network'].includes(p.state));
  const respond = async (p, accept) => {
    try { await api.netRespond(p.id, accept); toast(accept ? `${fullName(p)} fait désormais partie de ton réseau` : 'Invitation écartée'); ctx.rerender(); } catch (e) { toast(e.message, true); }
  };
  const personRow = (p, extra) => h('a', { class: 'person', href: `#/reseau/${p.id}` }, avatar(p),
    h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(p)), extra ? h('div', { class: 'sub' }, extra) : null),
    p.unread ? h('span', { class: 'count', 'aria-label': `${p.unread} non lus` }, p.unread) : null);
  return h('div', { class: 'stack lg' }, pageHead('Mon réseau', 'Tes frères et sœurs proches. Vos échanges restent entre vous deux : personne d\'autre, administrateurs compris, ne peut les lire.'),
    unreadN.length ? h('div', { class: 'stack' }, unreadN.map((n) => h('div', { class: 'card row' }, icon('bell'), h('span', null, n.body)))) : null,
    incoming.length ? h('section', { class: 'stack' }, h('h2', null, 'Invitations reçues'), incoming.map((p) => h('div', { class: 'card row between' },
      h('div', { class: 'row grow' }, avatar(p), h('strong', null, fullName(p))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: () => respond(p, true) }, icon('check'), 'Accepter'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: () => respond(p, false) }, 'Refuser'))))) : null,
    h('section', { class: 'stack' }, h('h2', null, `Mon réseau (${mine.length})`),
      mine.length ? mine.map((p) => personRow(p, p.last_at ? `Dernier échange : ${fmtDateTime(p.last_at)}` : 'Écris-lui un premier message')) : [empty('Ton réseau est vide. Ouvre la fiche d\'un membre dans « Membres » pour l\'ajouter.')]),
    others.length ? h('section', { class: 'stack' }, h('h2', null, 'Autres conversations'), others.map((p) => personRow(p, p.state === 'sent' ? 'Invitation envoyée' : p.state === 'removed' ? 'Retiré de ton réseau' : 'Pas encore dans ton réseau'))) : null);
}

async function chatView(ctx, otherId) {
  const dir = await api.directory();
  const other = dir.find((m) => m.id === otherId);
  if (!other || otherId === state.userId) return empty('Personne trouvée.');
  await api.signedUrls([other.photo_path]);
  let meta = await api.dmMeta(otherId);
  const head = h('div', { class: 'card row between' });
  const noteEl = h('p', { class: 'hint' });
  const act = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); await refreshMeta(); } catch (e) { toast(e.message, true); } };
  const chat = chatPanel({
    kind: 'dm', load: () => api.conversation(otherId), uploadPrefix: () => `dm/${pairKey(state.userId, otherId)}/`,
    send: async (body, att) => { await api.sendDm(otherId, body, att); await refreshMeta(); },
    onChanged: () => ctx.refreshCounters && ctx.refreshCounters(), emptyText: 'Aucun message pour l\'instant. Dis bonjour !',
  });
  function paintHead() {
    const st = meta.state, btns = [];
    if (st === 'none' || st === 'removed') btns.push(h('button', { class: 'btn sm primary', type: 'button', onclick: () => act(async () => { const r = await api.netInvite(otherId); toast(r === 'connected' ? `${fullName(other)} fait désormais partie de ton réseau` : 'Invitation envoyée'); }) }, icon('plus'), st === 'removed' ? 'Ajouter de nouveau' : 'Ajouter à mon réseau'));
    if (st === 'sent') btns.push(h('span', { class: 'pill' }, 'Invitation envoyée'));
    if (st === 'incoming') btns.push(h('button', { class: 'btn sm primary', type: 'button', onclick: () => act(() => api.netRespond(otherId, true), 'Ajouté à ton réseau') }, icon('check'), 'Accepter'), h('button', { class: 'btn sm ghost', type: 'button', onclick: () => act(() => api.netRespond(otherId, false)) }, 'Refuser'));
    if (st === 'network') btns.push(h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
      if (await confirmBox(`Retirer ${fullName(other)} de ton réseau ? Elle ou il ne sera pas prévenu(e), mais vous ne pourrez plus échanger tant que tu ne l'auras pas ajouté(e) de nouveau.`, 'Retirer')) act(() => api.netRemove(otherId), 'Retiré de ton réseau');
    } }, 'Retirer du réseau'));
    head.replaceChildren(h('div', { class: 'row grow' }, h('a', { class: 'icon-btn', href: '#/reseau', 'aria-label': 'Retour au réseau' }, icon('up')), avatar(other), h('strong', null, fullName(other))), h('div', { class: 'row' }, btns));
    noteEl.textContent = st === 'network' ? '' : st === 'removed' ? '' : `Avant d'être dans ton réseau, vous pouvez échanger 10 messages chacun. Il t'en reste ${meta.remaining}. Ajoute cette personne pour continuer sans limite.`;
    chat.setLocked(st === 'removed' ? 'Tu as retiré cette personne de ton réseau. Ajoute-la de nouveau pour reprendre les échanges.' : (st !== 'network' && meta.remaining <= 0) ? 'Limite de 10 messages atteinte. Ajoute cette personne à ton réseau pour continuer.' : null);
  }
  async function refreshMeta() { meta = await api.dmMeta(otherId); paintHead(); }
  paintHead(); await chat.reload(true);
  api.markDmRead(otherId).then(() => ctx.refreshCounters && ctx.refreshCounters());
  return h('div', { class: 'stack' }, head, noteEl, chat.node);
}
