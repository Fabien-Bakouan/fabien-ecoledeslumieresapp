import { h, icon, empty, fmtDateTime, fmtShort, safeUrl, toast } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { pageHead, pinButton } from '../ui.js';
import { announcementCard, meetingCard } from './home.js';

export async function favoritesView(ctx) {
  const [marks, anns, meetings, lib, msgs] = await Promise.all([api.myMarks(), api.listAnnouncements(), api.listMeetings(), api.listLibrary(), api.markedMessages()]);
  state.marks = Object.fromEntries(marks.map((m) => [`${m.kind}:${m.ref_id}`, { pinned: m.pinned, starred: m.starred }]));
  const has = (kind) => new Set(marks.filter((m) => m.kind === kind && m.pinned).map((m) => m.ref_id));
  const A = has('announcement'), M = has('meeting'), L = has('library');
  const section = (title, nodes) => nodes.length ? h('section', { class: 'stack' }, h('h2', null, title), nodes) : null;
  const where = (m) => m.kind === 'dm' ? `#/reseau/${m.other_id}` : m.kind === 'group' ? `#/commissions/${m.cid}` : m.member_side ? `#/assistance/${m.tid}` : '#/admin';
  const msgRow = (m) => h('a', { class: 'card stack', href: where(m) },
    h('div', { class: 'row between' }, h('strong', null, m.label || 'Conversation'), h('span', { class: 'pills' }, m.pinned ? h('span', { class: 'pill gold' }, icon('pin'), 'Épinglé') : null, m.starred ? h('span', { class: 'pill' }, icon('star'), 'Favori') : null)),
    h('div', null, (m.body || (m.n_att ? 'Pièce jointe' : '')).slice(0, 200)), h('div', { class: 'muted small' }, fmtDateTime(m.created_at)));
  const libOpen = async (it) => { try { const u = it.kind === 'link' ? safeUrl(it.url) : await api.fileUrl('library', it.storage_path); if (u) window.open(u, '_blank', 'noopener'); } catch (e) { toast(e.message, true); } };
  const out = [
    section('Annonces épinglées', anns.filter((a) => A.has(a.id)).map((a) => announcementCard(a, ctx.rerender))),
    section('Réunions épinglées', meetings.filter((m) => M.has(m.id)).map((m) => meetingCard(m, ctx.rerender))),
    section('Documents épinglés', lib.filter((i) => L.has(i.id)).map((it) => h('div', { class: 'card row between' }, h('strong', null, it.title), h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => libOpen(it) }, 'Ouvrir'), pinButton('library', it.id, ctx.rerender))))),
    section('Messages épinglés et favoris', msgs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(msgRow)),
  ].filter(Boolean);
  return h('div', { class: 'stack lg' }, pageHead('Favoris', 'Ce que tu as épinglé ou mis en favori. Personne d\'autre ne le voit.'), out.length ? out : empty('Rien d\'épinglé pour l\'instant. Utilise l\'épingle sur une annonce, un document, une réunion ou un message.'));
}
