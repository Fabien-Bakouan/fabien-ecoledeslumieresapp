import { h, icon, openModal, toast, confirmBox, loading, empty, errorBox, busy, fmtWhen, fmtDuration, fmtShort, dayParts, localHint, tzLabel, nextWeekly, safeUrl, zonedToDate, dateToZonedLocal } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { TYPE_LABEL, MEETING_TYPES } from '../data.js';
import { pageHead, pinButton, isPinned } from '../ui.js';

const endOf = (m) => new Date(m.starts_at).getTime() + (m.duration_minutes || 180) * 60000;
const isUpcoming = (m) => endOf(m) > Date.now();

function fact(label, value) { return h('div', null, h('dt', null, label), h('dd', null, value)); }

export function weeklyCard() {
  const w = nextWeekly();
  const link = safeUrl(state.settings.weekly_meet_link);
  const when = w ? fmtWhen(w.start) : null;
  const hint = w ? localHint(w.start) : null;
  return h('section', { class: 'card hero stack', 'aria-label': 'Réunion hebdomadaire' },
    h('div', null, h('div', { class: 'eyebrow' }, 'Réunion hebdomadaire'),
      h('h2', null, 'Chaque samedi, de 21 h à 23 h, sur Google Meet')),
    w ? h('p', null, w.live ? h('span', { class: 'live' }, 'En cours · ') : 'Prochaine : ', h('strong', null, `${when.date} à ${when.time}`),
        hint ? h('span', { class: 'muted' }, ` (chez toi : ${hint})`) : null) : null,
    h('div', { class: 'row' },
      link ? h('a', { class: 'btn primary', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('video'), 'Rejoindre sur Meet')
           : h('span', { class: 'pill' }, 'Lien Meet bientôt communiqué'),
      h('span', { class: 'hint' }, `Heures affichées : ${tzLabel()}`)));
}

export function meetingCard(m, onChange) {
  const d = new Date(m.starts_at), when = fmtWhen(d), dp = dayParts(d), hint = localHint(d);
  const link = safeUrl(m.link);
  const types = (m.types || []).map((t) => TYPE_LABEL[t]).filter(Boolean);
  const live = d <= new Date() && endOf(m) > Date.now();
  return h('article', { class: 'card meeting' },
    h('div', { class: 'datebox', 'aria-hidden': 'true' }, h('b', null, dp.day), h('span', null, dp.mon)),
    h('div', { class: 'grow' },
      h('h3', null, m.title || (types.length ? types.join(' · ') : 'Réunion')),
      h('div', { class: 'muted' }, when.date, live ? h('span', { class: 'live' }, ' · En cours') : null),
      h('dl', { class: 'facts' },
        fact('Heure', h('span', null, when.time, hint ? h('span', { class: 'muted' }, ` (chez toi : ${hint})`) : null)),
        fact('Durée prévue', h('span', null, fmtDuration(m.duration_minutes), h('span', { class: 'muted' }, ' · à la conduite du Saint-Esprit'))),
        fact('Type', types.length ? types.join(', ') : 'Non précisé'),
        fact('Intervenant', m.speaker && m.speaker.trim() ? m.speaker : 'Non précisé'),
        m.notes ? fact('Précisions', m.notes) : null)),
    h('div', { class: 'actions' },
      link ? h('a', { class: 'btn primary sm', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('video'), 'Rejoindre') : h('span', { class: 'pill' }, 'Lien à venir'),
      pinButton('meeting', m.id, onChange),
      can('meetings') ? [
        h('button', { class: 'btn sm', type: 'button', onclick: () => meetingForm(m, onChange) }, icon('edit'), 'Modifier'),
        h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
          if (await confirmBox('Supprimer cette réunion ?', 'Supprimer')) { try { await api.deleteMeeting(m.id); toast('Réunion supprimée'); onChange(); } catch (e) { toast(e.message, true); } }
        } }, icon('trash'), 'Supprimer')] : null));
}

export function meetingForm(m, onDone) {
  const e = !!m;
  const f = {
    title: h('input', { type: 'text', id: 'mt-title', maxlength: 120, value: m?.title || '', placeholder: 'Ex. Soirée de prière (facultatif)' }),
    when: h('input', { type: 'datetime-local', id: 'mt-when', required: true, value: m ? dateToZonedLocal(new Date(m.starts_at)) : '' }),
    dur: h('input', { type: 'number', id: 'mt-dur', min: 5, max: 1440, step: 5, value: m?.duration_minutes || '', placeholder: 'Vide = non précisée' }),
    speaker: h('input', { type: 'text', id: 'mt-sp', maxlength: 120, value: m?.speaker || '', placeholder: 'Vide = non précisé' }),
    link: h('input', { type: 'url', id: 'mt-link', maxlength: 300, value: m?.link || '', placeholder: 'https://meet.google.com/…' }),
    notes: h('textarea', { id: 'mt-notes', maxlength: 600 }, m?.notes || ''),
  };
  const checks = MEETING_TYPES.map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: k, checked: (m?.types || []).includes(k) }), label));
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer');
  const form = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'mt-title' }, 'Intitulé'), f.title),
    h('div', { class: 'grid2' },
      h('div', { class: 'field' }, h('label', { for: 'mt-when' }, 'Jour et heure *'), f.when, h('span', { class: 'hint' }, `Heure à saisir : ${tzLabel()}.`)),
      h('div', { class: 'field' }, h('label', { for: 'mt-dur' }, 'Durée prévue (minutes)'), f.dur, h('span', { class: 'hint' }, 'Indicative : le Saint-Esprit conduit.'))),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Type de réunion'), h('div', { class: 'pills' }, checks), h('span', { class: 'hint' }, 'Plusieurs choix possibles. Rien de coché = non précisé.')),
    h('div', { class: 'field' }, h('label', { for: 'mt-sp' }, 'Intervenant'), f.speaker),
    h('div', { class: 'field' }, h('label', { for: 'mt-link' }, 'Lien de la réunion'), f.link),
    h('div', { class: 'field' }, h('label', { for: 'mt-notes' }, 'Précisions'), f.notes),
    err, h('div', { class: 'row end' }, save));
  const close = openModal(e ? 'Modifier la réunion' : 'Programmer une réunion', form, { wide: true });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    const start = zonedToDate(f.when.value);
    if (!start) { err.textContent = 'Choisis le jour et l\'heure.'; return; }
    const link = f.link.value.trim();
    if (link && !safeUrl(link)) { err.textContent = 'Le lien doit commencer par https://'; return; }
    const dur = f.dur.value ? parseInt(f.dur.value, 10) : null;
    if (dur !== null && (dur < 5 || dur > 1440)) { err.textContent = 'Durée invalide.'; return; }
    const row = { title: f.title.value.trim() || null, starts_at: start.toISOString(), duration_minutes: dur,
      types: checks.map((c) => c.querySelector('input')).filter((i) => i.checked).map((i) => i.value),
      speaker: f.speaker.value.trim() || null, link: link || null, notes: f.notes.value.trim() || null };
    if (e) row.id = m.id;
    try { await busy(save, () => api.saveMeeting(row)); toast('Réunion enregistrée'); close(); onDone(); } catch (x) { err.textContent = x.message; }
  });
}

export function announcementCard(a, onChange) {
  return h('article', { class: 'card ann' },
    h('div', { class: 'row between' },
      h('div', { class: 'pills' }, a.pinned ? h('span', { class: 'pill gold' }, icon('pin'), 'Épinglée par l\'administration') : null, isPinned('announcement', a.id) ? h('span', { class: 'pill mine-pin' }, icon('pin'), 'Épinglée par moi') : null, h('time', { datetime: a.created_at }, fmtShort(a.created_at))),
      h('div', { class: 'row' }, pinButton('announcement', a.id, onChange), can('announcements') ? h('div', { class: 'row' },
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Modifier', onclick: () => announcementForm(a, onChange) }, icon('edit')),
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Supprimer', onclick: async () => {
          if (await confirmBox('Supprimer cette annonce ?', 'Supprimer')) { try { await api.deleteAnnouncement(a.id); toast('Annonce supprimée'); onChange(); } catch (e) { toast(e.message, true); } }
        } }, icon('trash'))) : null)),
    h('h3', null, a.title), a.body ? h('div', { class: 'body' }, a.body) : null);
}

export function announcementForm(a, onDone) {
  const t = h('input', { type: 'text', id: 'an-t', maxlength: 160, required: true, value: a?.title || '' });
  const b = h('textarea', { id: 'an-b', maxlength: 5000, rows: 7 }, a?.body || '');
  const pin = h('input', { type: 'checkbox', id: 'an-p', checked: !!a?.pinned });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Publier');
  const form = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'an-t' }, 'Titre *'), t),
    h('div', { class: 'field' }, h('label', { for: 'an-b' }, 'Message'), b),
    h('label', { class: 'check' }, pin, 'Épingler en haut de la liste'), err, h('div', { class: 'row end' }, save));
  const close = openModal(a ? 'Modifier l\'annonce' : 'Nouvelle annonce', form, { wide: true });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    if (!t.value.trim()) { err.textContent = 'Le titre est obligatoire.'; return; }
    const row = { title: t.value.trim(), body: b.value.trim(), pinned: pin.checked }; if (a) row.id = a.id;
    try { await busy(save, () => api.saveAnnouncement(row)); toast('Annonce publiée'); close(); onDone(); } catch (x) { err.textContent = x.message; }
  });
}
const sortAnn = (list) => [...list].sort((x, y) => (isPinned('announcement', y.id) - isPinned('announcement', x.id)) || (y.pinned - x.pinned) || (new Date(y.created_at) - new Date(x.created_at)));

export function whatsappCard() {
  const link = safeUrl(state.settings.whatsapp_link, 'https://chat.whatsapp.com/');
  return h('section', { class: 'card wa-card' },
    h('div', null, h('h3', null, 'Groupe WhatsApp de l\'École'), h('p', { class: 'muted small' }, 'Échanges, rappels et partages entre frères et sœurs.')),
    link ? h('a', { class: 'btn wa', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('chat'), 'Rejoindre le groupe')
         : h('span', { class: 'pill' }, can('settings') ? 'Ajoute le lien dans Administration › Réglages' : 'Lien bientôt disponible'));
}

/* ---------------- vues ---------------- */
export async function homeView(ctx) {
  const root = h('div', { class: 'stack lg' });
  const [meetings, anns] = await Promise.all([api.listMeetings(), api.listAnnouncements()]);
  const reload = ctx.rerender;
  const upcoming = meetings.filter(isUpcoming).sort((a, b) => (isPinned('meeting', b.id) - isPinned('meeting', a.id)) || (new Date(a.starts_at) - new Date(b.starts_at))).slice(0, 3);
  const who = state.me.prenoms || 'bien-aimé(e)';
  root.append(pageHead(`Bonjour ${who}`, 'Que votre lumière brille ainsi devant les hommes. (Matthieu 5:16)'),
    weeklyCard(),
    h('section', null, h('div', { class: 'section-title' }, h('h2', null, 'Réunions programmées'), h('a', { href: '#/reunions' }, 'Tout voir')),
      upcoming.length ? h('div', { class: 'stack' }, upcoming.map((m) => meetingCard(m, reload))) : empty('Aucune réunion spéciale programmée pour le moment.')),
    h('section', null, h('div', { class: 'section-title' }, h('h2', null, 'Dernières annonces'), h('a', { href: '#/annonces' }, 'Tout voir')),
      anns.length ? h('div', { class: 'stack' }, sortAnn(anns).slice(0, 2).map((a) => announcementCard(a, reload))) : empty('Aucune annonce pour le moment.')),
    whatsappCard());
  return root;
}

export async function meetingsView(ctx) {
  const root = h('div', { class: 'stack lg' });
  const meetings = await api.listMeetings();
  const up = meetings.filter(isUpcoming).sort((a, b) => (isPinned('meeting', b.id) - isPinned('meeting', a.id)) || (new Date(a.starts_at) - new Date(b.starts_at))), past = meetings.filter((m) => !isUpcoming(m)).reverse();
  const refresh = () => ctx.rerender();
  root.append(pageHead('Réunions programmées', `Heures affichées : ${tzLabel()}.`,
    can('meetings') ? h('button', { class: 'btn primary', type: 'button', onclick: () => meetingForm(null, refresh) }, icon('plus'), 'Programmer') : null),
    weeklyCard(),
    h('section', null, h('h2', { class: 'section-title' }, 'À venir'),
      up.length ? h('div', { class: 'stack' }, up.map((m) => meetingCard(m, refresh))) : empty('Aucune réunion spéciale à venir.')));
  if (past.length) {
    const box = h('div', { class: 'stack', hidden: true }, past.slice(0, 30).map((m) => meetingCard(m, refresh)));
    const btn = h('button', { class: 'btn ghost', type: 'button', 'aria-expanded': 'false', onclick: () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); btn.lastChild.textContent = box.hidden ? `Voir les réunions passées (${past.length})` : 'Masquer les réunions passées'; } }, icon('clock'), `Voir les réunions passées (${past.length})`);
    root.append(h('section', { class: 'stack' }, btn, box));
  }
  return root;
}

export async function announcementsView(ctx) {
  const anns = sortAnn(await api.listAnnouncements());
  return h('div', { class: 'stack lg' },
    pageHead('Annonces', 'Informations de l\'École.', can('announcements') ? h('button', { class: 'btn primary', type: 'button', onclick: () => announcementForm(null, ctx.rerender) }, icon('plus'), 'Nouvelle annonce') : null),
    anns.length ? h('div', { class: 'stack' }, anns.map((a) => announcementCard(a, ctx.rerender))) : empty('Aucune annonce pour le moment.'),
    whatsappCard());
}
