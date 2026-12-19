import { LOCALE } from './i18n.js';
import { h, icon, toast, confirmBox, openModal, fmtDateTime, linkify, fullName, safeUrl } from './util.js';
import * as api from './api.js';
import { state } from './state.js';
import { avatar } from './ui.js';
import { forwardMessages } from './forward.js';
import { guardMenu } from './menu-guard.js';
import { openMediaEditor, splitCaptions } from './media-editor.js';
import { chatAttachments } from './lightbox.js';
import { attachPicker, uploadAll, attachmentsView, attachmentChip, kindOf, mediaView, startVoiceRecorder } from './attach.js';

/* Emojis classés par thème ; les derniers utilisés apparaissent en premier. */
const EMOJI_CATS = [
  ['🙏', 'Foi', '🙏 ✝️ ⛪ 🕊️ 📖 🕯️ 🙌 🛐 ✨ 🌟 🔥 💡 👑 🕎 📿 🌅 🌄 🙇 🙇‍♀️ 🧎 🧎‍♀️ 💒 🍞 🍇 🍷 🐑 🦁 🌾 ⚓ 🗝️ 🛡️ ⚔️ 🎺 🪔'],
  ['😀', 'Visages', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🥲 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 😮‍💨 😌 😔 😪 😴 😷 🤒 🤕 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠'],
  ['👍', 'Gestes', '👍 👎 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🦾 👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫶 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 🫵 ✊ 👊 🤛 🤜 🙋 🙋‍♂️ 🙆 🙆‍♂️ 🙅 💁 🤷 🤦 🧑‍🤝‍🧑 👨‍👩‍👧‍👦 👪 👶 👧 👦 👩 👨 👵 👴'],
  ['❤️', 'Cœurs', '❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💖 💗 💓 💞 💕 💘 💝 💟 ❣️ 💔 ❤️‍🔥 ❤️‍🩹 💌 💐 🌹 🥀 🌷 🌸 💮'],
  ['🎉', 'Fête', '🎉 🎊 🥳 🎂 🍰 🎁 🎈 🎶 🎵 🎤 🎧 🎸 🎹 🥁 🎷 🎺 🎻 🪘 💃 🕺 🏆 🥇 🎖️ 🏅 ⭐ 🌟 💯 ✅ ✔️ ☑️ 🆗'],
  ['🌿', 'Nature', '☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌈 🌙 ⭐ 🌍 🌎 🌏 🌊 💧 🌱 🌿 🍀 🌳 🌴 🌵 🌻 🌼 🍁 🍂 🐦 🕊️ 🐑 🦋 🐝 🐟 🦁 🐘 🐶 🐱 🍎 🍌 🍊 🥭 🍉 🥥 🍚 🍲 🥘 ☕ 🍵 🥤'],
  ['📌', 'Objets', '📌 📎 📅 📆 ⏰ ⏳ ⌛ 📞 📱 💻 🖥️ 📷 🎥 📺 📻 🔔 📢 📣 💬 💭 🗨️ ✉️ 📩 📝 ✏️ 📚 📖 📕 🎓 🏫 🏠 🏡 🚗 🚌 ✈️ 🧳 💰 💵 🎁 🔑 🔒 ❓ ❗ ‼️ ⁉️ ⚠️ ❌ ⭕ 🚫 ➡️ ⬅️ ⬆️ ⬇️ 🔁 🆕'],
  ['🇧🇫', 'Drapeaux', '🇧🇫 🇨🇮 🇲🇱 🇳🇪 🇸🇳 🇹🇬 🇧🇯 🇬🇭 🇳🇬 🇨🇲 🇬🇦 🇨🇬 🇨🇩 🇹🇩 🇨🇫 🇬🇳 🇲🇦 🇩🇿 🇹🇳 🇲🇷 🇷🇼 🇧🇮 🇰🇪 🇺🇬 🇪🇹 🇿🇦 🇲🇬 🇭🇹 🇫🇷 🇧🇪 🇨🇭 🇨🇦 🇺🇸 🇬🇧 🇩🇪 🇮🇹 🇪🇸 🇮🇱'],
].map(([tab, name, list]) => [tab, name, [...new Set(list.split(' ').filter(Boolean))]]);
const RECENT_KEY = 'edl-emoji-recent';
const recentEmojis = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 24); } catch { return []; } };
const pushRecent = (e) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmojis().filter((x) => x !== e)].slice(0, 24))); } catch { /* */ } };
const dayLabel = (d) => { const x = new Date(d), t = new Date(), y = new Date(Date.now() - 864e5);
  return x.toDateString() === t.toDateString() ? 'Aujourd\'hui' : x.toDateString() === y.toDateString() ? 'Hier' : x.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }); };
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const hhmm = (d) => new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });

/** Aperçu court d'un message : texte, ou « Photo », « Note vocale »… */
export function messagePreview(m, max = 120) {
  const first = (m.attachments || [])[0] || m.att || null;
  return h('span', { class: 'msg-preview' }, first ? attachmentChip(first) : null, m.body ? ' ' + String(m.body).slice(0, max) + (m.body.length > max ? '…' : '') : (!first && m.n_att ? 'Pièce jointe' : ''));
}

/**
 * Discussion façon messagerie, partagée par les messages privés, l'assistance et les groupes.
 * kind : 'dm' | 'support' | 'group'
 */
/** Coches d'un message envoyé : ✓ envoyé, ✓✓ gris reçu (personne connectée), ✓✓ bleu lu ; micro bleu = note vocale écoutée. */
export function tickOf(status, played) {
  const st = status || 'sent';
  const lab = st === 'read' ? 'Lu' : st === 'received' ? 'Reçu' : 'Envoyé';
  return h('span', { class: `tick t-${st}`, title: played ? 'Écoutée' : lab, 'aria-label': played ? 'Note vocale écoutée' : lab },
    played ? h('span', { class: 'tick-mic' }, icon('mic')) : null, icon(st === 'sent' ? 'check' : 'check2'));
}

const QUICK_RX = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const MORE_RX = ['🔥', '👏', '🙌', '💯', '🥰', '😍', '🤗', '😊', '😇', '🤔', '😅', '😭', '😡', '🎉', '✨', '💪', '🤝', '✅', '🕊️', '✝️', '📖', '⭐', '👀', '👎'];
const RX_KINDS = ['dm', 'mgroup', 'group'];

export function chatPanel({ kind, load, send, uploadPrefix, showSender = false, senderName, canModerate = false, canGroupPin = false, onChanged, onPlayed, emptyText = 'Aucun message pour l\'instant.' }) {
  let msgs = [], lastSig = '', editing = null, locked = null, replyTo = null;
  const canReply = RX_KINDS.includes(kind);
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  const pinbar = h('div', { class: 'chat-pinbar', hidden: true });
  const composer = h('div', { class: 'chat-composer' });
  const selbar = h('div', { class: 'chat-selbar', hidden: true });
  const node = h('div', { class: 'chat' }, pinbar, list, selbar, composer);
  /* ---- sélection de plusieurs messages ---- */
  let selecting = false;
  const selected = new Set();
  const selMsgs = () => msgs.filter((m) => selected.has(m.id));
  function paintSel() {
    node.classList.toggle('selecting', selecting);
    composer.hidden = selecting; selbar.hidden = !selecting;
    list.querySelectorAll('.msg[data-id]').forEach((r) => r.classList.toggle('selected', selected.has(r.dataset.id)));
    if (!selecting) return;
    const n = selected.size;
    selbar.replaceChildren(
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Annuler la sélection', onclick: stopSelect }, icon('x')),
      h('strong', { class: 'grow sel-n' }, n ? `${n} choisi${n > 1 ? 's' : ''}` : 'Touche des messages'),
      h('button', { type: 'button', class: 'btn sm', disabled: !n, onclick: () => forwardMessages(selMsgs(), stopSelect) }, icon('send'), 'Transférer'),
      h('button', { type: 'button', class: 'btn sm danger', disabled: !n, onclick: () => delMany(selMsgs()) }, icon('trash'), 'Supprimer'));
  }
  function startSelect(m) { closeMenu(); selecting = true; selected.clear(); if (m) selected.add(m.id); paintSel(); }
  function stopSelect() { selecting = false; selected.clear(); paintSel(); }
  function toggleSel(id) { selected.has(id) ? selected.delete(id) : selected.add(id); paintSel(); }
  function delMany(ms) {
    if (!ms.length) return;
    const canAll = ms.every((m) => own(m) || canModerate);
    const n = ms.length;
    const run = async (all) => {
      close(); let ok = 0;
      for (const m of ms) { try { await api.deleteMessage(kind, m.id, all); ok++; } catch (e) { toast(e.message, true); } }
      toast(`${ok} message${ok > 1 ? 's' : ''} supprimé${ok > 1 ? 's' : ''} ${all ? 'pour tous' : 'pour toi'}`);
      stopSelect(); await reload(true); onChanged && onChanged();
    };
    const close = openModal(`Supprimer ${n} message${n > 1 ? 's' : ''} ?`, h('div', { class: 'stack' },
      h('p', null, canAll ? 'Choisis qui ne verra plus ces messages.' : 'Ces messages disparaîtront seulement de ton côté (certains ne sont pas les tiens).'),
      canAll ? h('p', { class: 'muted small' }, '« Pour tous » : les autres verront « Ce message a été supprimé » à leur place.') : null,
      h('div', { class: 'stack' },
        h('button', { class: 'btn', type: 'button', onclick: () => run(false) }, 'Supprimer pour moi'),
        canAll ? h('button', { class: 'btn danger', type: 'button', onclick: () => run(true) }, 'Supprimer pour tous') : null,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Annuler'))));
  }
  const picker = attachPicker();
  const text = h('textarea', { rows: 1, maxlength: 5000, placeholder: 'Écris ton message…', 'aria-label': 'Message', class: 'chat-input' });
  const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 140) + 'px'; };
  text.addEventListener('input', () => { grow(); paintSendMic(); });
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); doSend(); } });

  /* ---- messages ---- */
  const own = (m) => (m.own !== undefined ? m.own : m.mine);
  const note = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await reload(true); onChanged && onChanged(); } catch (e) { toast(e.message, true); } };
  const mark = (m, patch) => note(() => api.setMark(kind, m.id, patch.pin ?? null, patch.star ?? null), patch.pin === true ? 'Épinglé : retrouve-le aussi dans Favoris' : patch.star === true ? 'Ajouté à tes favoris' : null);
  const del = (m) => {
    const canAll = own(m) || canModerate;
    const close = openModal('Supprimer ce message ?', h('div', { class: 'stack' },
      h('p', null, canAll ? 'Choisis qui ne verra plus ce message.' : 'Ce message disparaîtra seulement de ton côté.'),
      canAll ? h('p', { class: 'muted small' }, '« Pour tous » : les autres verront « Ce message a été supprimé » à sa place.') : null,
      h('div', { class: 'stack' },
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); note(() => api.deleteMessage(kind, m.id, false), 'Supprimé pour toi'); } }, 'Supprimer pour moi'),
        canAll ? h('button', { class: 'btn danger', type: 'button', onclick: () => { close(); note(() => api.deleteMessage(kind, m.id, true), 'Supprimé pour tous'); } }, 'Supprimer pour tous') : null,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Annuler'))));
  };
  function report(m) {
    const reason = h('textarea', { id: 'rp-r', rows: 3, maxlength: 500, placeholder: 'Pourquoi ce message te gêne-t-il ? (facultatif)' });
    const close = openModal('Signaler ce message', h('div', { class: 'stack' },
      h('p', null, 'Ce message sera transmis, avec ton nom, aux responsables chargés de veiller au respect des valeurs de l\'École. La personne ne sera pas prévenue.'),
      h('div', { class: 'field' }, h('label', { for: 'rp-r' }, 'Motif'), reason),
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Annuler'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { await api.reportContent(kind, m.id, reason.value.trim()); close(); toast('Merci. Les responsables ont été prévenus 🙏'); } catch (e) { toast(e.message, true); } } }, icon('shield'), 'Signaler'))));
  }
  function startEdit(m, bubble) {
    editing = m.id;
    const ta = h('textarea', { rows: 3, maxlength: 5000, class: 'chat-input', 'aria-label': 'Modifier le message' }, m.body);
    const stop = () => { editing = null; reload(true); };
    const ok = h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
      const v = ta.value.trim(); if (!v || v === m.body) { stop(); return; }
      try { await api.editMessage(kind, m.id, v); toast('Message modifié'); onChanged && onChanged(); } catch (e) { toast(e.message, true); }
      stop();
    } }, 'Enregistrer');
    bubble.replaceChildren(ta, h('div', { class: 'row end' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: stop }, 'Annuler'), ok)); ta.focus();
  }
  let openMenu = null;
  const closeMenu = () => { if (openMenu) { const r = openMenu.closest('.msg'); r && r.classList.remove('menu-open'); openMenu.remove(); openMenu = null; } };
  document.addEventListener('click', (e) => { if (openMenu && !e.target.closest('.msg-menu, .msg-more')) closeMenu(); });
  function menu(m, anchor, bubble) {
    if (selecting) { toggleSel(m.id); return; }
    closeMenu();
    const it = (label, ic, fn, cls = '') => h('button', { type: 'button', class: 'menu-item ' + cls, role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, icon(ic), label);
    const items = [];
    if (canReply && !m.deleted) items.push(it('Répondre', 'reply', () => startReply(m)));
    if ((kind === 'mgroup' || kind === 'group') && !m.mine && !m.deleted && m.sender && m.sender.id) items.push(it('Répondre en privé', 'lock', () => replyPrivately(m)));
    if (!m.deleted) items.push(it('Transférer', 'send', () => forwardMessages([m])));
    items.push(it('Sélectionner', 'check', () => startSelect(m)));
    if (m.body) items.push(it('Copier le texte', 'copy', async () => { try { await navigator.clipboard.writeText(m.body); toast('Copié'); } catch { toast('Copie impossible ici', true); } }));
    items.push(it(m.pinned ? 'Retirer mon épingle' : 'Épingler (pour moi)', 'pin', () => mark(m, { pin: !m.pinned })));
    if (kind === 'dm' && !m.deleted) items.push(it(m.group_pinned ? 'Désépingler pour nous deux' : 'Épingler pour nous deux', 'pin', () => note(() => api.pinDmMessage(m.id, !m.group_pinned), m.group_pinned ? 'Désépinglé pour vous deux' : 'Épinglé pour vous deux')));
    if ((kind === 'group' || kind === 'mgroup') && canGroupPin) items.push(it(m.group_pinned ? 'Désépingler pour tous' : 'Épingler pour tous', 'pin', () => note(() => (kind === 'mgroup' ? api.pinMgroupMessage : api.pinGroupMessage)(m.id, !m.group_pinned), m.group_pinned ? 'Désépinglé pour tous' : 'Épinglé pour tous')));
    items.push(it(m.starred ? 'Retirer des favoris' : 'Ajouter aux favoris', 'star', () => mark(m, { star: !m.starred })));
    if (own(m) && m.body) items.push(it('Modifier', 'edit', () => startEdit(m, bubble)));
    if (!own(m) && !m.mine) items.push(it('Signaler à l\'administration', 'shield', () => report(m), 'warn'));
    items.push(it('Supprimer', 'trash', () => del(m), 'danger'));
    const bar = RX_KINDS.includes(kind) && !m.deleted ? rxBar(m) : null;
    const pop = guardMenu(h('div', { class: 'msg-menu', role: 'menu' }, bar, items));
    const row = anchor.closest('.msg'); row.classList.add('menu-open'); row.append(pop); openMenu = pop;
    // Près du bas de l'écran : le menu s'ouvre vers le haut pour rester visible.
    const lr = list.getBoundingClientRect(), pr = pop.getBoundingClientRect();
    if (pr.bottom > lr.bottom - 8) pop.classList.add('up');
    requestAnimationFrame(() => { const q = pop.getBoundingClientRect(); if (q.top < lr.top) { pop.classList.remove('up'); pop.scrollIntoView({ block: 'nearest' }); } });
    pop.firstChild && pop.firstChild.focus();
  }
  /* ---- réactions emoji (comme WhatsApp) ---- */
  async function react(m, emoji) {
    closeMenu();
    const prev = m.rx ? JSON.parse(JSON.stringify(m.rx)) : null;
    const val = m.rx && m.rx.mine === emoji ? null : emoji;
    const rx = m.rx ? { ...m.rx, r: { ...m.rx.r } } : { r: {}, mine: null, who: [] };
    if (rx.mine) { rx.r[rx.mine] = (rx.r[rx.mine] || 1) - 1; if (rx.r[rx.mine] <= 0) delete rx.r[rx.mine]; }
    if (val) rx.r[val] = (rx.r[val] || 0) + 1;
    rx.mine = val; rx.who = (rx.who || []).filter((w) => w[1] !== 'Toi').concat(val ? [[val, 'Toi']] : []);
    m.rx = Object.keys(rx.r).length ? rx : null; lastSig = ''; draw();
    try { await api.reactMessage(kind, m.id, val); await reload(true); } catch (e) { m.rx = prev; draw(); toast(e.message, true); }
  }
  function rxBar(m) {
    const mine = m.rx && m.rx.mine;
    const opt = (e) => h('button', { type: 'button', class: 'rx-opt' + (mine === e ? ' on' : ''), 'aria-label': `Réagir ${e}`, onclick: (ev) => { ev.stopPropagation(); react(m, e); } }, e);
    const more = h('button', { type: 'button', class: 'rx-opt rx-more', 'aria-label': 'Plus de réactions', onclick: (ev) => {
      ev.stopPropagation(); closeMenu();
      const close = openModal('Choisis une réaction', h('div', { class: 'rx-grid' }, [...QUICK_RX, ...MORE_RX].map((e) => h('button', { type: 'button', class: 'rx-opt' + (mine === e ? ' on' : ''), onclick: () => { close(); react(m, e); } }, e))));
    } }, icon('plus'));
    return h('div', { class: 'rx-bar' }, QUICK_RX.map(opt), more);
  }
  function rxChips(m) {
    if (!m.rx || !m.rx.r) return null;
    const ent = Object.entries(m.rx.r).sort((a, b) => b[1] - a[1]);
    const total = ent.reduce((s, [, n]) => s + n, 0);
    if (!total) return null;
    return h('button', { type: 'button', class: 'msg-rx' + (m.rx.mine ? ' mine-rx' : ''), 'aria-label': `${total} réaction${total > 1 ? 's' : ''} : voir qui a réagi`, onclick: (e) => {
      e.stopPropagation();
      const close = openModal(`Réactions (${total})`, h('div', { class: 'stack sm' },
        h('div', { class: 'rx-who' }, (m.rx.who || []).map(([em, name]) => h('div', { class: 'row between' }, h('span', null, name), h('span', { class: 'rx-big' }, em)))),
        m.rx.mine ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { close(); react(m, m.rx.mine); } }, icon('x'), 'Retirer ma réaction') : null));
    } }, ent.slice(0, 3).map(([em]) => h('span', null, em)), total > 1 ? h('span', { class: 'rx-n' }, total) : null);
  }
  /* Appui long (téléphone) ou clic droit (ordinateur) sur une bulle : réactions + options. */
  function holdToOpen(bubble, m, body, anchor) {
    let t = null, sx = 0, sy = 0, fired = false;
    const cancel = () => { clearTimeout(t); t = null; bubble.classList.remove('pressing'); };
    bubble.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('input[type=range], textarea, .msg-more, .msg-rx')) return;
      fired = false; sx = e.clientX; sy = e.clientY; bubble.classList.add('pressing');
      t = setTimeout(() => { t = null; fired = true; bubble.classList.remove('pressing'); if (navigator.vibrate) { try { navigator.vibrate(12); } catch {} } menu(m, anchor, body); }, 480);
    });
    bubble.addEventListener('pointermove', (e) => { if (t && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => bubble.addEventListener(ev, cancel));
    // Après un appui long, le « clic » qui suit ne doit pas lancer la lecture ni ouvrir un lien.
    bubble.addEventListener('touchend', (e) => { if (fired && e.cancelable) e.preventDefault(); });
    bubble.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
    bubble.addEventListener('contextmenu', (e) => { if (e.target.closest('input, textarea')) return; e.preventDefault(); cancel(); menu(m, anchor, body); });
  }
  /* ---- répondre à un message ---- */
  const snapOf = (m) => { const a = (m.attachments || [])[0];
    return { kind, id: m.id, who: m.mine ? 'Toi' : m.sender ? fullName(m.sender) : senderName ? senderName(m) : '', text: (m.body || '').slice(0, 160), mime: a ? a.mime : null, dur: a ? a.dur : null }; };
  const quoteText = (q) => q.text || (q.mime ? attachmentChip({ mime: q.mime, name: '', dur: q.dur }) : '');
  function startReply(m) { replyTo = snapOf(m); paintReply(); text.focus(); }
  function replyPrivately(m) {
    state.pendingReply = { ...snapOf(m), to: m.sender.id, place: null };
    location.hash = `#/reseau/${m.sender.id}`;
  }
  const replyBar = h('div', { class: 'reply-bar', hidden: true });
  function paintReply() {
    replyBar.hidden = !replyTo;
    if (!replyTo) { replyBar.replaceChildren(); return; }
    replyBar.replaceChildren(h('div', { class: 'reply-quote grow' },
      h('strong', null, replyTo.place ? `${replyTo.who} · ${replyTo.place}` : (replyTo.who || 'Message')), h('span', { class: 'ell' }, quoteText(replyTo))),
      h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Annuler la réponse', onclick: () => { replyTo = null; paintReply(); } }, icon('x')));
  }
  function quoteOf(m) {
    const q = m.reply; if (!q) return null;
    const jump = () => {
      if (q.kind !== kind && q.gid) { state.focusMsg = q.id; location.hash = q.kind === 'mgroup' ? `#/groupes/${q.gid}` : `#/commissions/${q.gid}`; return; }
      const el = q.kind === kind && list.querySelector(`#msg-${CSS.escape(q.id)}`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); } };
    const who = q.sender && q.sender === state.userId ? 'Toi' : q.who;
    return h('button', { type: 'button', class: 'msg-quote', onclick: (e) => { e.stopPropagation(); jump(); } },
      h('strong', null, q.place ? `${who} · ${q.place}` : who), h('span', { class: 'ell' }, quoteText(q)));
  }
  /* Glisser une bulle vers la droite pour y répondre (comme WhatsApp). */
  function swipeToReply(bubble, m) {
    if (!canReply) return;
    let x0 = null, y0 = 0, dx = 0, horiz = false;
    bubble.addEventListener('touchstart', (e) => { if (e.touches.length !== 1 || e.target.closest('input[type=range]')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = false; }, { passive: true });
    bubble.addEventListener('touchmove', (e) => {
      if (x0 === null) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!horiz) { if (Math.abs(my) > 12 && Math.abs(my) > Math.abs(mx)) { x0 = null; return; } if (mx > 12) { horiz = true; bubble.dispatchEvent(new Event('pointercancel')); } else return; }
      dx = Math.max(0, Math.min(mx, 90));
      bubble.style.setProperty('--sw', dx + 'px'); bubble.classList.add('swiping'); bubble.classList.toggle('swipe-ready', dx >= 60);
    }, { passive: true });
    const end = () => { if (x0 !== null && horiz && dx >= 60) { if (navigator.vibrate) { try { navigator.vibrate(10); } catch {} } startReply(m); }
      x0 = null; horiz = false; dx = 0; bubble.classList.remove('swiping', 'swipe-ready'); bubble.style.setProperty('--sw', '0px'); };
    bubble.addEventListener('touchend', end); bubble.addEventListener('touchcancel', end);
  }
  const bubbleOf = (m) => {
    const b = h('div', { class: 'bubble-body' });
    if (m.deleted) { b.append(h('em', { class: 'muted' }, icon('lock'), ' Ce message a été supprimé')); return b; }
    const qt = quoteOf(m); if (qt) b.append(qt);
    const at = chatAttachments(m.attachments, 'chat', { onPlay: !m.mine && onPlayed ? () => onPlayed(m) : null }); if (at) b.append(at);
    if (m.body) b.append(h('div', { class: 'msg-text' }, ...linkify(m.body)));
    return b;
  };
  function draw() {
    list.replaceChildren(); let day = '', prevSender = null;
    if (!msgs.length) list.append(h('div', { class: 'chat-empty' }, h('span', { class: 'chat-empty-ico' }, icon('chat')), h('p', null, emptyText)));
    msgs.forEach((m) => {
      const d = dayLabel(m.created_at);
      if (d !== day) { day = d; prevSender = null; list.append(h('div', { class: 'day-sep' }, h('span', null, d))); }
      const sid = m.mine ? 'me' : (m.sender && m.sender.id) || 'other', cont = sid === prevSender; prevSender = sid;
      const body = bubbleOf(m);
      const more = h('button', { type: 'button', class: 'msg-more', 'aria-label': 'Options du message', 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); menu(m, more, body); } }, icon('dots'));
      const who = cont ? null : !m.mine && showSender && m.sender ? h('div', { class: 'who' }, fullName(m.sender), m.sender.is_super ? h('span', { class: 'who-role' }, 'Fondateur') : m.sender.role === 'admin' ? h('span', { class: 'who-role' }, 'Admin') : null) : (!m.mine && senderName ? h('div', { class: 'who' }, senderName(m)) : null);
      const meta = h('div', { class: 'meta' }, m.pinned || m.group_pinned ? icon('pin') : null, m.starred ? icon('star') : null, m.edited_at && !m.deleted ? h('span', null, 'modifié') : null, h('time', null, hhmm(m.created_at)), m.mine ? tickOf(m.status, m.played) : null);
      const media = (m.attachments || []).length && !m.body ? ' media-only' : '';
      const row = h('div', { class: 'msg' + (m.mine ? ' mine' : '') + (cont ? ' cont' : ''), id: 'msg-' + m.id, dataset: { id: m.id } },
        showSender && !m.mine ? (cont ? h('span', { class: 'avatar-gap' }) : m.sender ? avatar(m.sender, 'sm') : null) : null,
        h('div', { class: 'bubble2' + media + (m.rx ? ' has-rx' : '') }, who, body, meta, m.deleted ? null : more, m.deleted ? null : rxChips(m)));
      if (!m.deleted) { holdToOpen(row.querySelector('.bubble2'), m, body, more); swipeToReply(row.querySelector('.bubble2'), m); }
      // En mode sélection, toucher un message le coche ou le décoche (au lieu d'ouvrir les liens ou de lire).
      row.addEventListener('click', (e) => { if (!selecting) return; e.preventDefault(); e.stopPropagation(); toggleSel(m.id); }, true);
      if (selected.has(m.id)) row.classList.add('selected');
      list.append(row);
    });
    const pins = msgs.filter((m) => (m.pinned || m.group_pinned) && !m.deleted);
    pinbar.hidden = !pins.length;
    if (pins.length) {
      const last = pins[pins.length - 1];
      pinbar.replaceChildren(h('button', { type: 'button', class: 'pin-jump', onclick: () => pinsModal(pins) }, h('span', { class: 'pin-ico' }, icon('pin')),
        h('span', { class: 'grow pin-txt' }, h('strong', null, pins.length > 1 ? `${pins.length} messages épinglés` : 'Message épinglé'), messagePreview(last, 60)), icon('chevron')));
    }
  }
  const focus = (id) => {
    const el = document.getElementById('msg-' + id); if (!el) return false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); return true;
  };
  function pinsModal(pins) {
    const close = openModal(pins.length > 1 ? `${pins.length} messages épinglés` : 'Message épinglé', h('div', { class: 'pin-list' }, [...pins].reverse().map((m) => {
      const first = (m.attachments || [])[0], k = first ? kindOf(first.mime, first.name) : null;
      const thumb = first && (k === 'image' || k === 'video') ? h('div', { class: 'pin-thumb' }, mediaView('chat', first)) : null;
      return h('div', { class: 'pin-card' + (m.mine ? ' mine' : '') },
        h('div', { class: 'pin-card-head' }, h('span', { class: 'pin-who' }, m.mine ? 'Toi' : m.sender ? fullName(m.sender) : senderName ? senderName(m) : 'Message reçu'),
          h('span', { class: 'muted small' }, fmtDateTime(m.created_at)), m.group_pinned ? h('span', { class: 'pill gold xs' }, 'Pour tous') : null),
        thumb, h('div', { class: 'pin-body' }, first && !thumb ? attachmentChip(first) : null, m.body ? h('p', null, String(m.body).slice(0, 400)) : null),
        h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn xs', onclick: () => { close(); focus(m.id); } }, icon('chat'), 'Voir dans la discussion')));
    })), { wide: true });
  }
  async function reload(force) {
    if (editing && !force) return;
    const known = new Set(msgs.map((m) => m.id));
    msgs = await load();
    const fresh = known.size ? msgs.filter((m) => !known.has(m.id) && !m.mine).length : 0;
    if (RX_KINDS.includes(kind)) {
      const rx = await api.messageReactions(kind, msgs.filter((m) => !m.deleted).map((m) => m.id)).catch(() => ({}));
      msgs.forEach((m) => { m.rx = rx[m.id] || null; });
    }
    const sig = JSON.stringify(msgs.map((m) => [m.id, m.edited_at, m.deleted, m.pinned, m.starred, m.group_pinned, m.status, m.played, m.rx, m.reply && m.reply.id, (m.attachments || []).map((x) => (x.expired ? 'x' : x.path || ''))]));
    if (sig === lastSig && !force) return;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80, first = !lastSig;
    lastSig = sig; draw();
    if (first) { initial = state.focusMsg || 'bottom'; state.focusMsg = null; applyInitial(); return; }
    if (atBottom) list.scrollTop = list.scrollHeight;
    else if (fresh) unseen += fresh;
    paintDown && paintDown();
  }
  /* Le fil n'a pas encore de taille tant qu'il n'est pas affiché : on attend qu'il en ait une. */
  let initial = null;
  const applyInitial = () => {
    if (!initial || !list.clientHeight) return;
    const id = initial; initial = null;
    if (id === 'bottom' || !focus(id)) list.scrollTop = list.scrollHeight;
  };
  if (window.ResizeObserver) new ResizeObserver(applyInitial).observe(list);
  /* Les photos et vidéos arrivent après coup : on reste collé en bas si on y était. */
  let stick = true, unseen = 0;
  const downBadge = h('span', { class: 'chat-down-n', hidden: true });
  const downBtn = h('button', { type: 'button', class: 'chat-down', hidden: true, 'aria-label': 'Aller aux derniers messages', onclick: () => { list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }); } }, icon('chevron'), downBadge);
  node.append(downBtn);
  const paintDown = () => {
    const far = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (far < 80) unseen = 0;
    downBtn.hidden = far < 250 && !unseen;
    downBadge.hidden = !unseen; downBadge.textContent = unseen > 99 ? '99+' : String(unseen);
    downBtn.setAttribute('aria-label', unseen ? `${unseen} nouveau${unseen > 1 ? 'x' : ''} message${unseen > 1 ? 's' : ''} : aller en bas` : 'Aller aux derniers messages');
  };
  list.addEventListener('scroll', () => { stick = list.scrollHeight - list.scrollTop - list.clientHeight < 120; paintDown(); }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(() => node.style.setProperty('--composer-h', composer.offsetHeight + 'px')).observe(composer);
  const restick = () => { if (stick && !initial) list.scrollTop = list.scrollHeight; };
  list.addEventListener('load', restick, true); list.addEventListener('loadedmetadata', restick, true);

  /* ---- zone d'écriture ---- */
  let rec = null;
  const emojiBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Emojis', 'aria-expanded': 'false', onclick: (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; emojiBtn.setAttribute('aria-expanded', String(!pop.hidden)); } }, icon('smile'));
  const insertEmoji = (e) => { const s = text.selectionStart ?? text.value.length; text.setRangeText(e, s, text.selectionEnd ?? s, 'end'); pushRecent(e); text.focus(); paintSendMic(); };
  const emoGrid = h('div', { class: 'emoji-grid', role: 'listbox', 'aria-label': 'Choisir un emoji' });
  const emoTabs = h('div', { class: 'emoji-tabs', role: 'tablist' });
  const showCat = (i) => {
    const list = i < 0 ? recentEmojis() : EMOJI_CATS[i][2];
    emoGrid.replaceChildren(...(list.length ? list.map((e) => h('button', { type: 'button', role: 'option', 'aria-label': e, onclick: () => insertEmoji(e) }, e)) : [h('p', { class: 'muted small emoji-empty' }, 'Tes emojis récents apparaîtront ici.')]));
    emoGrid.scrollTop = 0;
    [...emoTabs.children].forEach((b, k) => b.setAttribute('aria-selected', String(k - 1 === i)));
  };
  emoTabs.append(h('button', { type: 'button', role: 'tab', 'aria-label': 'Récents', title: 'Récents', onclick: (ev) => { ev.stopPropagation(); showCat(-1); } }, '🕘'),
    ...EMOJI_CATS.map(([tab, name], i) => h('button', { type: 'button', role: 'tab', 'aria-label': name, title: name, onclick: (ev) => { ev.stopPropagation(); showCat(i); } }, tab)));
  const pop = h('div', { class: 'emoji-pop', hidden: true }, emoTabs, emoGrid);
  showCat(recentEmojis().length ? -1 : 0);
  const offDoc = new AbortController();
  document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.emoji-pop') && !e.target.closest('[aria-label=Emojis]')) pop.hidden = true; }, { signal: offDoc.signal });
  // Photos et vidéos : on les prépare d'abord dans l'éditeur (recadrer, couper, légende), puis on les envoie en un seul message.
  const isMedia = (f) => (/^image\//.test(f.type || '') && !/svg/.test(f.type || '')) || /^video\//.test(f.type || '');
  async function editAndSend(media) {
    const res = await openMediaEditor(media, { maxVideo: 180 });
    if (!res || !res.length) return;
    const { body, captions } = splitCaptions(res, text.value.trim());
    await doSend({ files: res.map((r) => r.file), captions, body });
  }
  const fileIn = h('input', { type: 'file', multiple: true, class: 'sr', onchange: () => {
    const all = [...fileIn.files]; fileIn.value = '';
    const media = all.filter(isMedia), docs = all.filter((f) => !isMedia(f));
    for (const f of docs) { if (!picker.add(f)) break; }
    paintSendMic();
    if (media.length) editAndSend(media);
  } });
  const clip = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Joindre une photo, une vidéo ou un document', onclick: () => fileIn.click() }, icon('paperclip'));
  const recBar = h('div', { class: 'rec-bar', hidden: true });
  const micBtn = h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Enregistrer une note vocale', onclick: startRec }, icon('mic'));
  const sendBtn = h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Envoyer', onclick: () => doSend() }, icon('send'));
  const paintSendMic = () => { const has = text.value.trim() || picker.files().length; sendBtn.hidden = !has; micBtn.hidden = !!has; };
  const row = h('div', { class: 'compose-row' }, h('div', { class: 'compose-pill' }, emojiBtn, text, clip), fileIn, micBtn, sendBtn);
  async function startRec() {
    let r;
    try { r = await startVoiceRecorder(); } catch (e) { toast(e.message, true); return; }
    const timeEl = h('span', { class: 'rec-time', 'aria-live': 'off' }, '0:00');
    const finish = async (sendNow) => {
      clearInterval(rec.timer); rec = null; recBar.hidden = true; row.hidden = false;
      const f = await r.stop();
      if (f.size > 50 * 1024 * 1024) { toast('Note vocale trop longue.', true); return; }
      picker.add(f); paintSendMic();
      if (sendNow) doSend(); else toast('Note vocale prête : appuie sur Envoyer');
    };
    rec = { r, timer: setInterval(() => { const s = Math.round((Date.now() - r.t0) / 1000); timeEl.textContent = fmtClock(s); if (s >= 300) finish(false); }, 400) };
    recBar.replaceChildren(
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Annuler la note vocale', onclick: () => { clearInterval(rec.timer); r.cancel(); rec = null; recBar.hidden = true; row.hidden = false; } }, icon('trash')),
      h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), timeEl, h('span', { class: 'rec-wave', 'aria-hidden': 'true' }, Array.from({ length: 14 }, () => h('i'))), h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Envoyer la note vocale', onclick: () => finish(true) }, icon('send')));
    recBar.hidden = false; row.hidden = true;
  }
  async function doSend(prepared) {
    if (sendBtn.disabled) return;
    const body = prepared ? prepared.body : text.value.trim(), files = prepared ? [...prepared.files, ...picker.files()] : picker.files(); if (!body && !files.length) return;
    sendBtn.disabled = true; node.classList.add('sending');
    try {
      const att = files.length ? await uploadAll(uploadPrefix(), files) : [];
      if (prepared) prepared.captions.forEach((c, i) => { if (c && att[i]) att[i].caption = c.slice(0, 1000); });
      const mid = await send(body, att);
      if (replyTo && mid && typeof mid === 'string') { const r = replyTo; replyTo = null; paintReply(); await api.setMessageReply(kind, mid, r.kind, r.id).catch(() => {}); }
      text.value = ''; grow(); picker.clear(); pop.hidden = true; paintSendMic(); await reload(true); list.scrollTop = list.scrollHeight; onChanged && onChanged();
    } catch (e) { toast(e.message, true); } finally { sendBtn.disabled = false; node.classList.remove('sending'); }
  }
  function paintComposer() {
    if (locked) { composer.replaceChildren(h('p', { class: 'chat-locked' }, icon('lock'), h('span', null, locked))); return; }
    composer.replaceChildren(replyBar, pop, picker.list, recBar, row); paintSendMic();
  }
  paintComposer();
  const timer = setInterval(() => { if (!document.body.contains(node)) { clearInterval(timer); offDoc.abort(); if (rec) { try { rec.r.cancel(); } catch {} } return; } reload(false).catch(() => {}); }, 7000);
  /* Favoris, médias, fichiers et liens de cette discussion */
  function openInfo(startTab = 'star') {
    const live = msgs.filter((m) => !m.deleted);
    const whoOf = (m) => (m.mine ? 'Toi' : m.sender ? fullName(m.sender) : senderName ? senderName(m) : '');
    const goBtn = (m, close) => h('button', { type: 'button', class: 'btn xs ghost', onclick: () => { close(); focus(m.id); } }, icon('chat'), 'Voir dans la discussion');
    const head = (m) => h('div', { class: 'ci-head' }, h('strong', null, whoOf(m)), h('span', { class: 'muted small' }, fmtDateTime(m.created_at)));
    const atts = (want) => live.flatMap((m) => (m.attachments || []).filter((a) => a.path && !a.expired && want(kindOf(a.mime, a.name))).map((a) => ({ m, a }))).reverse();
    const links = live.flatMap((m) => (String(m.body || '').match(/https:\/\/[^\s<>"']+/g) || []).map((u) => ({ m, u: u.replace(/[).,;!?]+$/, '') }))).reverse();
    const stars = live.filter((m) => m.starred).reverse();
    const media = atts((k) => k === 'image' || k === 'video'), files = atts((k) => k !== 'image' && k !== 'video');
    const tabs = [['star', `Favoris (${stars.length})`], ['media', `Médias (${media.length})`], ['files', `Fichiers (${files.length})`], ['links', `Liens (${links.length})`]];
    const bar = h('div', { class: 'ci-tabs', role: 'tablist' });
    const panel = h('div', { class: 'ci-panel' });
    let close = () => {};
    const none = (t) => h('p', { class: 'muted ci-empty' }, t);
    const paint = (tab) => {
      bar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === tab)));
      if (tab === 'star') panel.replaceChildren(...(stars.length ? stars.map((m) => h('div', { class: 'ci-item' }, head(m), bubbleOf(m), h('div', { class: 'row end' }, goBtn(m, close)))) : [none('Aucun favori. Appuie longuement sur un message, puis « Ajouter aux favoris ».')]));
      else if (tab === 'media') panel.replaceChildren(media.length ? h('div', { class: 'ci-grid' }, media.map(({ m, a }) => h('div', { class: 'ci-media' }, mediaView('chat', a), h('div', { class: 'ci-cap' }, h('span', { class: 'muted small ell' }, `${whoOf(m)} · ${fmtDateTime(m.created_at)}`), goBtn(m, close))))) : none('Aucune photo ni vidéo partagée.'));
      else if (tab === 'files') panel.replaceChildren(...(files.length ? files.map(({ m, a }) => h('div', { class: 'ci-item' }, head(m), mediaView('chat', a), h('div', { class: 'row end' }, goBtn(m, close)))) : [none('Aucun fichier ni note vocale.')]));
      else panel.replaceChildren(...(links.length ? links.map(({ m, u }) => { const url = safeUrl(u); return h('div', { class: 'ci-item ci-link' }, head(m),
          url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: 'ci-url' }, icon('link'), ' ', u) : h('span', null, u), h('div', { class: 'row end' }, goBtn(m, close))); }) : [none('Aucun lien partagé.')]));
    };
    tabs.forEach(([k, l]) => bar.append(h('button', { type: 'button', role: 'tab', dataset: { k }, onclick: () => paint(k) }, l)));
    paint(startTab);
    close = openModal('Favoris, médias et liens', h('div', { class: 'stack' }, bar, panel, live.length >= 300 ? h('p', { class: 'muted small' }, 'Parmi les 300 derniers messages.') : null), { wide: true });
  }
  /* photo de fond (personnelle ou du groupe) */
  const setBackground = (url) => {
    if (url) { node.style.setProperty('--chat-photo', `url("${url.replace(/"/g, '%22')}")`); node.classList.add('has-photo'); }
    else { node.style.removeProperty('--chat-photo'); node.classList.remove('has-photo'); }
  };
  return { node, reload, setBackground, openInfo, setLocked: (msg) => { locked = msg || null; paintComposer(); }, setReply: (q) => { replyTo = q; paintReply(); text.focus(); } };
}
