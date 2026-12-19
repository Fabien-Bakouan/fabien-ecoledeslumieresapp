import { LOCALE } from '../i18n.js';
import { h, icon, toast, empty, confirmBox, fullName, norm, debounce } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead, chatScreen } from '../ui.js';
import { chatPanel, tickOf } from '../chat.js';
import { attachmentChip } from '../attach.js';
import { backgroundButton } from '../chat-bg.js';
import { guardMenu } from '../menu-guard.js';

const pairKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

/** « 14:32 », « Hier », « lun. », « 12/11 » comme dans WhatsApp. */
export function shortWhen(d) {
  if (!d) return '';
  const x = new Date(d), now = new Date(), y = new Date(Date.now() - 864e5);
  if (x.toDateString() === now.toDateString()) return x.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  if (x.toDateString() === y.toDateString()) return 'Hier';
  if (now - x < 6 * 864e5) return x.toLocaleDateString(LOCALE, { weekday: 'short' });
  return x.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' });
}

export async function networkView(ctx) {
  const id = ctx.param;
  if (id) return chatView(ctx, id);
  const [people, notifs, pinList] = await Promise.all([api.getNetwork(), api.myNotifications(), api.chatPins().catch(() => [])]);
  const pins = new Map(pinList.map((x) => [x.other_id, x.pinned_at]));
  await api.signedUrls(people.map((p) => p.photo_path));
  const unreadN = notifs.filter((n) => !n.read_at);
  if (unreadN.length) api.markNotificationsRead().then(() => ctx.refreshCounters && ctx.refreshCounters());
  const incoming = people.filter((p) => p.state === 'incoming');
  // Épinglées d'abord (la dernière épinglée en haut), puis non lues, puis les plus récentes.
  const convs = people.filter((p) => p.state !== 'incoming').sort((a, b) => pins.has(b.id) - pins.has(a.id) || (pins.get(b.id) || '').localeCompare(pins.get(a.id) || '') || (b.unread > 0) - (a.unread > 0) || (b.last_at || '').localeCompare(a.last_at || '') || a.nom.localeCompare(b.nom, 'fr'));
  const totalUnread = convs.reduce((s, p) => s + (p.unread || 0), 0);
  const respond = async (p, accept) => {
    try { await api.netRespond(p.id, accept); toast(accept ? `${fullName(p)} fait désormais partie de ton réseau` : 'Invitation écartée'); ctx.rerender(); } catch (e) { toast(e.message, true); }
  };
  const statusLine = (p) => {
    if (p.last_body || p.last_att) return h('span', { class: 'conv-last' }, p.last_mine ? tickOf(p.last_status) : null, p.last_att ? attachmentChip(p.last_att) : null, p.last_body ? ' ' + p.last_body : '');
    if (p.state === 'sent') return 'Invitation envoyée · en attente';
    if (p.state === 'removed') return 'Retiré de ton réseau';
    if (p.state !== 'network') return 'Pas encore dans ton réseau';
    return p.last_at ? 'Touche pour voir la discussion' : 'Dis-lui bonjour 👋';
  };
  const togglePin = async (p) => {
    const on = !pins.has(p.id);
    try { await api.setChatPin(p.id, on); toast(on ? 'Discussion épinglée en haut' : 'Discussion désépinglée'); ctx.rerender(); } catch (e) { toast(e.message, true); }
  };
  const row = (p) => holdMenu(h('a', { class: 'conv' + (p.unread ? ' unread' : '') + (pins.has(p.id) ? ' pinned' : ''), href: `#/reseau/${p.id}`, dataset: { q: norm(fullName(p)) } }, avatar(p),
    h('div', { class: 'conv-mid' },
      h('div', { class: 'conv-top' }, h('span', { class: 'conv-name ell' }, fullName(p)), pins.has(p.id) ? h('span', { class: 'conv-pin', title: 'Épinglée', 'aria-label': 'Épinglée' }, icon('pin')) : null, h('span', { class: 'conv-time' }, shortWhen(p.last_at))),
      h('div', { class: 'conv-bottom' }, h('span', { class: 'conv-sub ell' }, p.unread ? h('strong', { class: 'new-msg' }, p.unread > 1 ? `${p.unread} nouveaux messages` : 'Nouveau message') : statusLine(p)),
        p.unread ? h('span', { class: 'unread-badge', 'aria-label': `${p.unread} non lus` }, p.unread) : null))),
    () => [[pins.has(p.id) ? 'Désépingler' : 'Épingler en haut', 'pin', () => togglePin(p)]]);
  const list = h('div', { class: 'conv-list' }, convs.length ? convs.map(row) : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-green' }, icon('chat')),
    h('strong', null, 'Aucune discussion pour l\'instant'), h('p', { class: 'muted' }, 'Ouvre la fiche d\'un membre dans « Mes frères et sœurs en Christ » pour lui écrire ou l\'ajouter à ton réseau.'), h('a', { class: 'btn primary sm', href: '#/membres' }, icon('users'), 'Mes frères et sœurs'))]);
  const search = h('input', { type: 'search', class: 'search', placeholder: 'Rechercher une discussion', 'aria-label': 'Rechercher une discussion' });
  search.addEventListener('input', debounce(() => { const q = norm(search.value); list.querySelectorAll('.conv').forEach((r) => { r.hidden = !!q && !r.dataset.q.includes(q); }); }, 100));

  return h('div', { class: 'stack network' },
    pageHead('Discussions', totalUnread ? `${totalUnread} message${totalUnread > 1 ? 's' : ''} non lu${totalUnread > 1 ? 's' : ''}` : 'Tes échanges privés : personne d\'autre ne peut les lire, administrateurs compris.',
      h('a', { class: 'btn sm', href: '#/membres' }, icon('plus'), 'Nouvelle')),
    unreadN.length ? h('div', { class: 'notif-stack' }, unreadN.map((n) => h('div', { class: 'notif' }, h('span', { class: 'notif-ico' }, icon('bell')), h('span', null, n.body)))) : null,
    incoming.length ? h('section', { class: 'invites' }, h('div', { class: 'section-label' }, `Invitations reçues (${incoming.length})`), incoming.map((p) => h('div', { class: 'invite' },
      avatar(p), h('div', { class: 'grow' }, h('strong', null, fullName(p)), h('div', { class: 'muted small' }, 'souhaite rejoindre ton réseau')),
      h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: () => respond(p, true) }, icon('check'), 'Accepter'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: () => respond(p, false) }, 'Refuser'))))) : null,
    convs.length > 5 ? search : null,
    list,
    convs.length ? h('p', { class: 'muted small conv-hint' }, 'Astuce : appuie longuement sur une discussion pour l\'épingler en haut.') : null,
    receiptsToggle());
}

/** Appui long (ou clic droit) sur une ligne : petit menu (comme WhatsApp). Un appui court ouvre la discussion. */
let openConvMenu = null;
const closeConvMenu = () => { if (openConvMenu) { openConvMenu.remove(); openConvMenu = null; } };
export function holdMenu(el, items) {
  let t = null, sx = 0, sy = 0, fired = false;
  const show = (x, y) => {
    closeConvMenu();
    const pop = guardMenu(h('div', { class: 'conv-menu', role: 'menu' }, items().map(([label, ic, fn]) => h('button', { type: 'button', class: 'menu-item', role: 'menuitem', onclick: () => { closeConvMenu(); fn(); } }, icon(ic), label))));
    document.body.append(pop); openConvMenu = pop;
    const r = pop.getBoundingClientRect();
    pop.style.setProperty('left', Math.max(8, Math.min(x - r.width / 2, innerWidth - r.width - 8)) + 'px');
    pop.style.setProperty('top', Math.max(8, Math.min(y + 8, innerHeight - r.height - 8)) + 'px');
    setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!pop.contains(ev.target)) { closeConvMenu(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
    pop.firstChild && pop.firstChild.focus();
  };
  const cancel = () => { clearTimeout(t); t = null; el.classList.remove('pressing'); };
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    fired = false; sx = e.clientX; sy = e.clientY; el.classList.add('pressing');
    t = setTimeout(() => { t = null; fired = true; el.classList.remove('pressing'); if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* */ } } show(sx, sy); }, 480);
  });
  el.addEventListener('pointermove', (e) => { if (t && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, cancel));
  el.addEventListener('touchend', (e) => { if (fired && e.cancelable) e.preventDefault(); });
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); cancel(); show(e.clientX, e.clientY); });
  return el;
}

/** Réglage « Confirmations de lecture » (comme WhatsApp : si on le coupe, on ne voit plus non plus celles des autres). */
function receiptsToggle() {
  const on = !state.me || state.me.read_receipts !== false;
  const box = h('input', { type: 'checkbox', role: 'switch', checked: on });
  box.addEventListener('change', async () => {
    const v = box.checked; box.disabled = true;
    try { await api.setReadReceipts(v); if (state.me) state.me.read_receipts = v; toast(v ? 'Confirmations de lecture activées' : 'Confirmations de lecture désactivées'); }
    catch (e) { box.checked = !v; toast(e.message, true); }
    box.disabled = false;
  });
  return h('section', { class: 'card receipts' },
    h('label', { class: 'switch-row' }, h('span', { class: 'grow' }, h('strong', null, 'Confirmations de lecture'),
      h('span', { class: 'muted small block' }, 'Montre aux autres que tu as lu leurs messages et écouté leurs notes vocales. Si tu désactives, tu ne verras plus non plus quand ils lisent les tiens.')), box),
    h('div', { class: 'tick-legend muted small' }, tickOf('sent'), ' Envoyé ', tickOf('received'), ' Reçu ', tickOf('read'), ' Lu ', tickOf('read', true), ' Écoutée'));
}

async function chatView(ctx, otherId) {
  const dir = await api.directory();
  const other = dir.find((m) => m.id === otherId);
  if (!other || otherId === state.userId) return empty('Personne trouvée.');
  await api.signedUrls([other.photo_path]);
  let meta = await api.dmMeta(otherId);
  const act = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); await refreshMeta(); } catch (e) { toast(e.message, true); } };
  const chat = chatPanel({
    kind: 'dm', senderName: () => fullName(other), load: async () => { const r = await api.conversation(otherId); if (!document.hidden && document.body.contains(scr.node)) api.markDmRead(otherId).catch(() => {}); return r; },
    onPlayed: (m) => api.markDmPlayed(m.id).catch(() => {}), uploadPrefix: () => `dm/${pairKey(state.userId, otherId)}/`,
    send: async (body, att) => { const id = await api.sendDm(otherId, body, att); await refreshMeta(); return id; },
    onChanged: () => ctx.refreshCounters && ctx.refreshCounters(), emptyText: 'Aucun message pour l\'instant. Dis bonjour 👋',
  });
  const actions = h('div', { class: 'row nowrap' });
  const scr = chatScreen({ back: '#/reseau', lead: h('a', { href: '#/membres', class: 'cs-avatar', 'aria-hidden': 'true', tabindex: '-1' }, avatar(other, 'sm')), title: fullName(other), sub: '', actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Favoris, médias et liens', title: 'Favoris, médias et liens', onclick: () => chat.openInfo() }, icon('star')), backgroundButton({ kind: 'dm', target: otherId, apply: chat.setBackground }), actions], chat: chat.node });
  function paint() {
    const st = meta.state, btns = [];
    if (st === 'none' || st === 'removed') btns.push(h('button', { class: 'btn xs primary', type: 'button', onclick: () => act(async () => { const r = await api.netInvite(otherId); toast(r === 'connected' ? `${fullName(other)} fait désormais partie de ton réseau` : 'Invitation envoyée'); }) }, icon('plus'), 'Ajouter'));
    if (st === 'incoming') btns.push(h('button', { class: 'btn xs primary', type: 'button', onclick: () => act(() => api.netRespond(otherId, true), 'Ajouté à ton réseau') }, icon('check'), 'Accepter'));
    if (st === 'network') btns.push(h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer du réseau', title: 'Retirer du réseau', onclick: async () => {
      if (await confirmBox(`Retirer ${fullName(other)} de ton réseau ? Elle ou il ne sera pas prévenu(e), mais vous ne pourrez plus échanger tant que tu ne l'auras pas ajouté(e) de nouveau.`, 'Retirer')) act(() => api.netRemove(otherId), 'Retiré de ton réseau');
    } }, icon('dots')));
    actions.replaceChildren(...btns);
    scr.setSub(st === 'network' ? 'Dans ton réseau · discussion privée' : st === 'sent' ? 'Invitation envoyée' : st === 'incoming' ? 'T\'a invité(e) dans son réseau' : 'Pas encore dans ton réseau');
    scr.setNotice(st === 'network' || st === 'removed' ? '' : `Avant d'être dans ton réseau, vous pouvez échanger 10 messages chacun. Il t'en reste ${meta.remaining}.`);
    chat.setLocked(st === 'removed' ? 'Tu as retiré cette personne de ton réseau. Ajoute-la de nouveau pour reprendre les échanges.' : (st !== 'network' && meta.remaining <= 0) ? 'Limite de 10 messages atteinte. Ajoute cette personne à ton réseau pour continuer.' : null);
  }
  async function refreshMeta() { meta = await api.dmMeta(otherId); paint(); }
  paint(); await chat.reload(true);
  if (state.pendingReply && state.pendingReply.to === otherId) { chat.setReply(state.pendingReply); state.pendingReply = null; }
  api.markDmRead(otherId).then(() => ctx.refreshCounters && ctx.refreshCounters());
  return scr.node;
}
