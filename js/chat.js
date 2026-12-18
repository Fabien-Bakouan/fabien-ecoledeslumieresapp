import { h, icon, toast, busy, confirmBox, openModal, empty, fmtDateTime, linkify, fullName } from './util.js';
import * as api from './api.js';
import { avatar } from './ui.js';
import { attachPicker, uploadAll, attachmentsView } from './attach.js';

const EMOJIS = '🙏 ❤️ 🙌 ✝️ 🕊️ 📖 🔥 ✨ 🌟 💛 😀 😁 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😎 🤗 🤔 😮 😢 😭 😅 😌 🥹 😴 👍 👏 💪 🤝 👋 🙋 🎉 🎶 🎵 🎤 🎸 🥁 ⛪ 🕯️ 💡 🌅 🌿 🌹 ☀️ 🌈 💐 🍞 🍷 ✅ ❌ ⭐ 💯 ❓ ❗ 📌 📎 📅 ⏰ 📞 💬 🏠 🌍 🇧🇫 🇲🇦 🇫🇷'.split(' ');
const dayLabel = (d) => { const x = new Date(d), t = new Date(), y = new Date(Date.now() - 864e5);
  return x.toDateString() === t.toDateString() ? 'Aujourd\'hui' : x.toDateString() === y.toDateString() ? 'Hier' : x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Discussion façon messagerie, partagée par les messages privés, l'assistance et les groupes.
 * kind : 'dm' | 'support' | 'group'
 * load() → liste de messages {id, mine, own?, body, attachments, created_at, edited_at, deleted, pinned, starred, group_pinned?, sender?}
 */
export function chatPanel({ kind, load, send, uploadPrefix, showSender = false, senderName, canModerate = false, canGroupPin = false, onChanged, emptyText = 'Aucun message pour l\'instant.' }) {
  let msgs = [], lastSig = '', editing = null, locked = null;
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  const pinbar = h('div', { class: 'chat-pinbar', hidden: true });
  const composer = h('div', { class: 'chat-composer' });
  const node = h('div', { class: 'chat' }, pinbar, list, composer);
  const picker = attachPicker();
  const text = h('textarea', { rows: 1, maxlength: 5000, placeholder: 'Message', 'aria-label': 'Message', class: 'chat-input' });
  text.addEventListener('input', () => { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 140) + 'px'; });
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); doSend(); } });

  /* ---- messages ---- */
  const own = (m) => (m.own !== undefined ? m.own : m.mine);
  const note = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await reload(true); onChanged && onChanged(); } catch (e) { toast(e.message, true); } };
  const mark = (m, patch) => note(() => api.setMark(kind, m.id, patch.pin ?? null, patch.star ?? null));
  const del = (m) => {
    const canAll = own(m) || canModerate;
    const close = openModal('Supprimer ce message ?', h('div', { class: 'stack' },
      h('p', null, canAll ? 'Choisis qui ne verra plus ce message.' : 'Ce message disparaîtra seulement de ton côté.'),
      h('div', { class: 'stack' },
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); note(() => api.deleteMessage(kind, m.id, false), 'Supprimé pour toi'); } }, 'Supprimer pour moi'),
        canAll ? h('button', { class: 'btn danger', type: 'button', onclick: () => { close(); note(() => api.deleteMessage(kind, m.id, true), 'Supprimé pour tous'); } }, 'Supprimer pour tous') : null,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Annuler'))));
  };
  function startEdit(m, bubble) {
    editing = m.id;
    const ta = h('textarea', { rows: 3, maxlength: 5000, class: 'chat-input', 'aria-label': 'Modifier le message' }, m.body);
    const stop = () => { editing = null; reload(true); };
    const ok = h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
      const v = ta.value.trim(); if (!v || v === m.body) { stop(); return; }
      if (!(await confirmBox('Enregistrer la modification de ce message ? La mention « modifié » sera visible.', 'Enregistrer'))) return;
      try { await api.editMessage(kind, m.id, v); toast('Message modifié'); onChanged && onChanged(); } catch (e) { toast(e.message, true); }
      stop();
    } }, 'Enregistrer');
    bubble.replaceChildren(ta, h('div', { class: 'row end' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: stop }, 'Annuler'), ok)); ta.focus();
  }
  let openMenu = null;
  const closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; } };
  document.addEventListener('click', (e) => { if (openMenu && !e.target.closest('.msg-menu, .msg-more')) closeMenu(); });
  function menu(m, anchor, bubble) {
    closeMenu();
    const it = (label, ic, fn, cls = '') => h('button', { type: 'button', class: 'menu-item ' + cls, role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, icon(ic), label);
    const items = [];
    if (m.body) items.push(it('Copier le texte', 'copy', async () => { try { await navigator.clipboard.writeText(m.body); toast('Copié'); } catch { toast('Copie impossible ici', true); } }));
    items.push(it(m.pinned ? 'Retirer mon épingle' : 'Épingler (pour moi)', 'pin', () => mark(m, { pin: !m.pinned })));
    if (kind === 'group' && canGroupPin) items.push(it(m.group_pinned ? 'Désépingler pour tous' : 'Épingler pour tous', 'pin', () => note(() => api.pinGroupMessage(m.id, !m.group_pinned), m.group_pinned ? 'Désépinglé pour tous' : 'Épinglé pour tous')));
    items.push(it(m.starred ? 'Retirer des favoris' : 'Ajouter aux favoris', 'star', () => mark(m, { star: !m.starred })));
    if (own(m) && m.body) items.push(it('Modifier', 'edit', () => startEdit(m, bubble)));
    items.push(it('Supprimer', 'trash', () => del(m), 'danger'));
    const pop = h('div', { class: 'msg-menu', role: 'menu' }, items);
    anchor.closest('.msg').append(pop); openMenu = pop;
    pop.firstChild && pop.firstChild.focus();
  }
  const bubbleOf = (m) => {
    const b = h('div', { class: 'bubble-body' });
    if (m.deleted) { b.append(h('em', { class: 'muted' }, icon('lock'), ' Ce message a été supprimé')); return b; }
    if (m.body) b.append(h('div', { class: 'msg-text' }, ...linkify(m.body)));
    const at = attachmentsView(m.attachments); if (at) b.append(at);
    return b;
  };
  function draw() {
    list.replaceChildren(); let day = '';
    if (!msgs.length) list.append(empty(emptyText));
    msgs.forEach((m) => {
      const d = dayLabel(m.created_at);
      if (d !== day) { day = d; list.append(h('div', { class: 'day-sep' }, h('span', null, d))); }
      const body = bubbleOf(m);
      const more = h('button', { type: 'button', class: 'msg-more icon-btn sm', 'aria-label': 'Options du message', 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); menu(m, more, body); } }, icon('dots'));
      const who = !m.mine && showSender && m.sender ? h('div', { class: 'who' }, fullName(m.sender), m.sender.is_super ? ' · Fondateur' : m.sender.role === 'admin' ? ' · Administrateur' : '') : (!m.mine && senderName ? h('div', { class: 'who' }, senderName(m)) : null);
      const meta = h('div', { class: 'meta' }, m.pinned || m.group_pinned ? icon('pin') : null, m.starred ? icon('star') : null, m.edited_at && !m.deleted ? h('span', null, 'modifié') : null, h('time', null, new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })));
      const row = h('div', { class: 'msg' + (m.mine ? ' mine' : ''), id: 'msg-' + m.id, dataset: { id: m.id } },
        showSender && !m.mine && m.sender ? avatar(m.sender, 'sm') : null,
        h('div', { class: 'bubble2' }, who, body, meta, m.deleted ? null : more));
      list.append(row);
    });
    const pins = msgs.filter((m) => (m.pinned || m.group_pinned) && !m.deleted);
    pinbar.hidden = !pins.length;
    if (pins.length) {
      const last = pins[pins.length - 1];
      pinbar.replaceChildren(h('button', { type: 'button', class: 'pin-jump', onclick: () => pinsModal(pins) }, icon('pin'), h('span', { class: 'grow' }, `${pins.length} épinglé${pins.length > 1 ? 's' : ''} · ${(last.body || 'Pièce jointe').slice(0, 70)}`)));
    }
  }
  function pinsModal(pins) {
    const close = openModal('Messages épinglés', h('div', { class: 'stack' }, pins.map((m) => h('button', { type: 'button', class: 'card pin-row', onclick: () => { close(); const el = document.getElementById('msg-' + m.id); el && el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } },
      h('div', { class: 'muted small' }, `${m.group_pinned ? 'Épinglé pour tous · ' : ''}${fmtDateTime(m.created_at)}`), h('div', null, (m.body || 'Pièce jointe').slice(0, 160))))));
  }
  async function reload(force) {
    if (editing && !force) return;
    msgs = await load();
    const sig = JSON.stringify(msgs.map((m) => [m.id, m.edited_at, m.deleted, m.pinned, m.starred, m.group_pinned]));
    if (sig === lastSig && !force) return;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80, first = !lastSig;
    lastSig = sig; draw();
    if (first || atBottom) list.scrollTop = list.scrollHeight;
  }

  /* ---- zone d'écriture ---- */
  let rec = null;
  const emojiBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Emojis', 'aria-expanded': 'false', onclick: (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; emojiBtn.setAttribute('aria-expanded', String(!pop.hidden)); } }, icon('smile'));
  const pop = h('div', { class: 'emoji-pop', hidden: true, role: 'listbox', 'aria-label': 'Choisir un emoji' }, EMOJIS.map((e) => h('button', { type: 'button', role: 'option', 'aria-label': e, onclick: () => {
    const s = text.selectionStart ?? text.value.length; text.setRangeText(e, s, text.selectionEnd ?? s, 'end'); text.focus(); } }, e)));
  document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.emoji-pop') && !e.target.closest('[aria-label=Emojis]')) pop.hidden = true; });
  const fileIn = h('input', { type: 'file', multiple: true, class: 'sr', onchange: () => { for (const f of fileIn.files) { if (f.size > 25 * 1024 * 1024) { toast(`« ${f.name} » dépasse 25 Mo.`, true); continue; } if (!picker.add(f)) break; } fileIn.value = ''; } });
  const clip = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Joindre un fichier, une image ou une vidéo', onclick: () => fileIn.click() }, icon('paperclip'));
  const recBar = h('div', { class: 'rec-bar', hidden: true });
  const micBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Enregistrer une note vocale', onclick: startRec }, icon('mic'));
  const sendBtn = h('button', { type: 'button', class: 'btn primary send', 'aria-label': 'Envoyer', onclick: () => doSend() }, icon('send'));
  async function startRec() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('L\'enregistrement vocal n\'est pas disponible sur cet appareil.', true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('Autorise le micro dans ton navigateur pour envoyer une note vocale.', true); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = []; let t0 = Date.now(), cancelled = false;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop()); clearInterval(rec.timer); rec = null; recBar.hidden = true; text.hidden = false;
      if (cancelled || !chunks.length) return;
      const type = (mr.mimeType || mime || 'audio/webm').split(';')[0], ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
      const f = new File(chunks, `note-vocale.${ext}`, { type }); f.dur = Math.max(1, Math.round((Date.now() - t0) / 1000));
      if (f.size > 25 * 1024 * 1024) { toast('Note vocale trop longue.', true); return; }
      picker.add(f); toast('Note vocale prête : appuie sur Envoyer');
    };
    const timeEl = h('span', { class: 'rec-time', 'aria-live': 'off' }, '0:00');
    rec = { mr, timer: setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); timeEl.textContent = fmtClock(s); if (s >= 300) mr.stop(); }, 500) };
    recBar.replaceChildren(h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), h('strong', null, 'Enregistrement'), timeEl, h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { cancelled = true; mr.stop(); } }, 'Annuler'),
      h('button', { type: 'button', class: 'btn primary sm', onclick: () => mr.stop() }, icon('stop'), 'Terminer'));
    recBar.hidden = false; text.hidden = true; mr.start();
  }
  async function doSend() {
    const body = text.value.trim(), files = picker.files(); if (!body && !files.length) return;
    sendBtn.disabled = true;
    try {
      const att = files.length ? await uploadAll(uploadPrefix(), files) : [];
      await send(body, att); text.value = ''; text.style.height = 'auto'; picker.clear(); pop.hidden = true; await reload(true); list.scrollTop = list.scrollHeight; onChanged && onChanged();
    } catch (e) { toast(e.message, true); } finally { sendBtn.disabled = false; }
  }
  function paintComposer() {
    if (locked) { composer.replaceChildren(h('p', { class: 'muted chat-locked' }, icon('lock'), ' ', locked)); return; }
    composer.replaceChildren(pop, picker.list, recBar, h('div', { class: 'compose-row' }, emojiBtn, clip, fileIn, text, micBtn, sendBtn));
  }
  paintComposer();
  const timer = setInterval(() => { if (!document.body.contains(node)) { clearInterval(timer); if (rec) { try { rec.mr.stop(); } catch {} } return; } reload(false).catch(() => {}); }, 7000);
  return { node, reload, setLocked: (msg) => { locked = msg || null; paintComposer(); } };
}
