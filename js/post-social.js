/* Sous chaque post : réactions emoji, commentaires, réponses et « j'aime » sur les commentaires. */
import { h, icon, toast, confirmBox, fullName } from './util.js';
import { state, can } from './state.js';
import * as api from './api.js';
import { avatar } from './ui.js';

export const REACTIONS = [['👍', 'J\'aime'], ['❤️', 'Avec amour'], ['🙏', 'Amen'], ['🔥', 'Puissant'], ['😂', 'Drôle'], ['😮', 'Waouh'], ['😢', 'Triste'], ['👎', 'Je n\'aime pas']];
const canModerate = () => !!(state.me.is_super || can('moderation') || can('documents'));

function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Barre sociale d'un post. `info` = { reactions: {emoji: n}, mine, comments }. */
export function socialBar(item, info = {}) {
  let reactions = { ...(info.reactions || {}) }, mine = info.mine || null, count = info.comments || 0, open = false;
  const summary = h('button', { type: 'button', class: 'soc-summary' });
  const ccount = h('button', { type: 'button', class: 'soc-ccount' });
  const likeBtn = h('button', { type: 'button', class: 'soc-btn' });
  const commentLbl = h('span', null, 'Voir les commentaires');
  const picker = h('div', { class: 'react-picker', role: 'menu', hidden: true });
  const commentsBox = h('div', { class: 'soc-comments', hidden: true });
  const total = () => Object.values(reactions).reduce((a, b) => a + b, 0);

  const paint = () => {
    const top = Object.entries(reactions).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    summary.replaceChildren(...(top.length ? [h('span', { class: 'soc-emojis' }, top.map(([e]) => h('span', null, e))), h('span', null, String(total()))] : []));
    summary.hidden = !top.length;
    ccount.textContent = count ? `${count} commentaire${count > 1 ? 's' : ''}` : '';
    ccount.hidden = !count;
    likeBtn.replaceChildren(mine ? h('span', { class: 'soc-em' }, mine) : icon('heart'));
    likeBtn.setAttribute('aria-label', mine ? `Ta réaction : ${mine}` : 'Réagir');
    commentLbl.textContent = open ? 'Masquer les commentaires' : 'Voir les commentaires';
    likeBtn.classList.toggle('on', !!mine);
  };
  const setReaction = async (e) => {
    const prev = mine, prevR = { ...reactions };
    if (mine) reactions[mine] = Math.max(0, (reactions[mine] || 1) - 1);
    mine = e === mine ? null : e;
    if (mine) reactions[mine] = (reactions[mine] || 0) + 1;
    picker.hidden = true; paint();
    likeBtn.classList.add('pop'); setTimeout(() => likeBtn.classList.remove('pop'), 400);
    try { await api.reactPost(item.id, mine); } catch (err) { mine = prev; reactions = prevR; paint(); toast(err.message, true); }
  };
  REACTIONS.forEach(([e, l], i) => picker.append(h('button', { type: 'button', role: 'menuitem', class: 'react-opt', 'aria-label': e, onclick: () => setReaction(e) }, e)));
  picker.querySelectorAll('.react-opt').forEach((b, i) => b.style.setProperty('--i', i));

  // Toucher : 👍 direct ; appui long ou survol : choix de l'emoji.
  let timer = null, longPressed = false;
  likeBtn.addEventListener('pointerdown', () => { longPressed = false; timer = setTimeout(() => { longPressed = true; picker.hidden = false; }, 420); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => likeBtn.addEventListener(ev, () => clearTimeout(timer)));
  likeBtn.addEventListener('click', () => { if (longPressed) return; mine ? setReaction(mine) : setReaction('👍'); });
  likeBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  const more = h('button', { type: 'button', class: 'soc-more', 'aria-label': 'Choisir une réaction', onclick: () => { picker.hidden = !picker.hidden; } }, '😊');
  document.addEventListener('click', (e) => { if (!picker.hidden && !picker.contains(e.target) && e.target !== more && !likeBtn.contains(e.target)) picker.hidden = true; });

  const toggleComments = async (focus) => {
    open = !open || focus === true;
    commentsBox.hidden = !open; paint();
    if (open) await loadComments(item, commentsBox, (n) => { count = n; paint(); }, focus === true);
  };
  const commentBtn = h('button', { type: 'button', class: 'soc-btn', onclick: () => toggleComments() }, icon('chat'), commentLbl);
  summary.addEventListener('click', () => toggleComments(true));
  ccount.addEventListener('click', () => toggleComments());
  paint();
  return h('div', { class: 'social' },
    h('div', { class: 'soc-top' }, summary, h('span', { class: 'grow' }), ccount),
    h('div', { class: 'soc-actions' }, h('div', { class: 'soc-like' }, picker, likeBtn, more), commentBtn),
    commentsBox);
}

async function loadComments(item, box, onCount, focus) {
  box.replaceChildren(h('div', { class: 'muted small' }, 'Chargement…'));
  let list = [];
  try { list = await api.postComments(item.id); await api.signedUrls(list.map((c) => c.author && c.author.photo_path)); }
  catch (e) { box.replaceChildren(h('p', { class: 'err small' }, e.message)); return; }
  onCount(list.length);
  const reload = () => loadComments(item, box, onCount, false);
  const roots = list.filter((c) => !c.parent_id);
  const replies = (id) => list.filter((c) => c.parent_id === id);
  const thread = h('div', { class: 'cm-list' }, roots.map((c) => h('div', { class: 'cm-thread' }, commentView(item, c, reload, list),
    replies(c.id).length ? h('div', { class: 'cm-replies' }, replies(c.id).map((r) => commentView(item, r, reload, list))) : null)));
  const composer = commentComposer(item, null, reload);
  box.replaceChildren(roots.length ? thread : h('p', { class: 'muted small cm-empty' }, 'Sois le premier à commenter 🙏'), composer);
  if (focus) composer.querySelector('textarea').focus();
}

function commentComposer(item, parent, reload, onCancel) {
  const ta = h('textarea', { rows: 1, maxlength: 2000, placeholder: parent ? `Répondre à ${fullName(parent.author)}…` : 'Écris un commentaire…', 'aria-label': 'Commentaire' });
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; };
  ta.addEventListener('input', grow);
  const send = h('button', { type: 'button', class: 'icon-btn cm-send', 'aria-label': 'Envoyer', onclick: async () => {
    const v = ta.value.trim(); if (!v) return;
    send.disabled = true;
    try { await api.addPostComment(item.id, v, parent && parent.id); ta.value = ''; reload(); } catch (e) { toast(e.message, true); }
    send.disabled = false;
  } }, icon('send'));
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); send.click(); } });
  return h('div', { class: 'cm-composer' + (parent ? ' reply' : '') }, avatar(state.me, 'xs'), h('div', { class: 'cm-input' }, ta, send),
    onCancel ? h('button', { type: 'button', class: 'linklike small', onclick: onCancel }, 'Annuler') : null);
}

function commentView(item, c, reload, list) {
  const body = h('div', { class: 'cm-body' }, c.body);
  const likes = h('button', { type: 'button', class: 'cm-act' + (c.liked ? ' on' : '') });
  const paintLikes = () => { likes.replaceChildren(c.liked ? '❤️' : '🤍', c.likes ? ' ' + c.likes : ''); likes.setAttribute('aria-label', c.liked ? 'Retirer mon cœur' : 'Mettre un cœur'); likes.classList.toggle('on', c.liked); };
  likes.addEventListener('click', async () => {
    c.liked = !c.liked; c.likes += c.liked ? 1 : -1; paintLikes();
    try { await api.likeComment(c.id, c.liked); } catch (e) { c.liked = !c.liked; c.likes += c.liked ? 1 : -1; paintLikes(); toast(e.message, true); }
  });
  paintLikes();
  const slot = h('div');
  const replyBtn = h('button', { type: 'button', class: 'cm-act', onclick: () => {
    const root = c.parent_id ? list.find((x) => x.id === c.parent_id) || c : c;
    slot.replaceChildren(commentComposer(item, c.parent_id ? { ...root, author: c.author } : c, reload, () => slot.replaceChildren()));
    slot.querySelector('textarea').focus();
  } }, 'Répondre');
  const edit = c.mine ? h('button', { type: 'button', class: 'cm-act', onclick: () => {
    const ta = h('textarea', { rows: 2, maxlength: 2000 }); ta.value = c.body;
    const save = h('button', { type: 'button', class: 'btn primary xs', onclick: async () => { try { await api.editPostComment(c.id, ta.value); reload(); } catch (e) { toast(e.message, true); } } }, 'Enregistrer');
    body.replaceChildren(ta, h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn ghost xs', onclick: () => body.replaceChildren(c.body) }, 'Annuler'), save));
    ta.focus();
  } }, 'Modifier') : null;
  const del = c.mine || canModerate() ? h('button', { type: 'button', class: 'cm-act danger', onclick: async () => {
    if (!(await confirmBox(c.mine ? 'Supprimer ton commentaire ?' : 'Supprimer ce commentaire (contenu inapproprié) ?', 'Supprimer'))) return;
    try { await api.deletePostComment(c.id); toast('Commentaire supprimé'); reload(); } catch (e) { toast(e.message, true); }
  } }, 'Supprimer') : null;
  return h('div', { class: 'cm' }, avatar(c.author, 'xs'),
    h('div', { class: 'grow cm-main' },
      h('div', { class: 'cm-bubble' }, h('div', { class: 'cm-name' }, fullName(c.author)), body),
      h('div', { class: 'cm-meta' }, h('span', { class: 'muted' }, ago(c.created_at), c.edited_at ? ' · modifié' : ''), likes, replyBtn, edit, del),
      slot));
}
