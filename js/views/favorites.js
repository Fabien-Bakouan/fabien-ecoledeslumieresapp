import { h, icon, empty, fmtDateTime } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { announcementCard, meetingCard } from './home.js';
import { libraryCard } from './library.js';
import { attachmentChip, kindOf, mediaView } from '../attach.js';

const KIND = { dm: ['Discussion privée', 'chat', 't-green'], group: ['Commission', 'layers', 't-violet'], mgroup: ['Groupe', 'users', 't-coral'], support: ['Assistance', 'lifebuoy', 't-teal'] };

export async function favoritesView(ctx) {
  const [marks, anns, meetings, lib, msgs] = await Promise.all([api.myMarks(), api.listAnnouncements(), api.listMeetings(), api.listLibrary(), api.markedMessages()]);
  state.marks = Object.fromEntries(marks.map((m) => [`${m.kind}:${m.ref_id}`, { pinned: m.pinned, starred: m.starred }]));
  const has = (kind) => new Set(marks.filter((m) => m.kind === kind && m.pinned).map((m) => m.ref_id));
  const A = has('announcement'), M = has('meeting'), L = has('library');
  const where = (m) => m.kind === 'dm' ? `#/reseau/${m.other_id}` : m.kind === 'group' ? `#/commissions/${m.cid}` : m.kind === 'mgroup' ? `#/groupes/${m.gid}` : m.member_side ? `#/assistance/${m.tid}` : '#/admin';

  const msgCard = (m) => {
    const [kl, ki, kt] = KIND[m.kind] || ['Message', 'chat', 't-blue'];
    const att = m.att || null, k = att ? kindOf(att.mime, att.name) : null;
    const thumb = att && (k === 'image' || k === 'video') ? h('div', { class: 'fav-thumb' }, mediaView('chat', att)) : null;
    return h('a', { class: 'fav-msg', href: where(m), onclick: () => { state.focusMsg = m.id; } },
      h('div', { class: 'fav-head' }, h('span', { class: `avatar sm ${kt}` }, icon(ki)),
        h('div', { class: 'grow' }, h('div', { class: 'strong ell' }, m.label || 'Conversation'), h('div', { class: 'muted small' }, `${kl} · ${fmtDateTime(m.created_at)}`)),
        h('span', { class: 'fav-flags' }, m.pinned ? icon('pin') : null, m.starred ? icon('star') : null)),
      thumb,
      h('div', { class: 'fav-body' }, att && !thumb ? attachmentChip(att) : null, !att && m.n_att ? h('span', { class: 'att-tag' }, icon('paperclip'), `${m.n_att} pièce${m.n_att > 1 ? 's' : ''} jointe${m.n_att > 1 ? 's' : ''}`) : null,
        m.body ? h('p', null, String(m.body).slice(0, 220) + (m.body.length > 220 ? '…' : '')) : null),
      h('span', { class: 'fav-go' }, 'Voir dans la discussion', icon('chevron')));
  };

  const sections = {
    msgs: ['Messages', msgs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(msgCard)],
    anns: ['Annonces', anns.filter((a) => A.has(a.id)).map((a) => announcementCard(a, ctx.rerender))],
    meet: ['Réunions', meetings.filter((m) => M.has(m.id)).map((m) => meetingCard(m, ctx.rerender))],
    docs: ['Documents', lib.filter((i) => L.has(i.id)).map((it) => libraryCard(it, { onPin: ctx.rerender }))],
  };
  const keys = Object.keys(sections).filter((k) => sections[k][1].length);
  if (!keys.length) return h('div', { class: 'stack lg' }, pageHead('Favoris', 'Ce que tu as épinglé ou mis de côté. Toi seul le vois.'),
    h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-gold' }, icon('star')), h('strong', null, 'Rien de mis de côté pour l\'instant'),
      h('p', { class: 'muted' }, 'Dans une discussion, touche les trois points d\'un message puis « Épingler » ou « Ajouter aux favoris ». Tu peux aussi épingler une annonce, une réunion ou un document.')));
  let cur = state.favTab && keys.includes(state.favTab) ? state.favTab : keys[0];
  const body = h('div', { class: 'stack fav-list' });
  const chips = h('div', { class: 'chips', role: 'tablist' });
  const paint = () => {
    state.favTab = cur;
    chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === cur)));
    body.replaceChildren(...sections[cur][1]);
  };
  keys.forEach((k) => chips.append(h('button', { type: 'button', role: 'tab', class: 'chip', dataset: { k }, onclick: () => { cur = k; paint(); } }, sections[k][0], h('span', { class: 'chip-n' }, sections[k][1].length))));
  paint();
  return h('div', { class: 'stack lg' }, pageHead('Favoris', 'Ce que tu as épinglé ou mis de côté. Toi seul le vois.'), chips, body);
}
