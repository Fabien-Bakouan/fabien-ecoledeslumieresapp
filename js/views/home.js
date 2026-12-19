import { linkify, h, icon, openModal, toast, confirmBox, loading, empty, errorBox, busy, fmtWhen, fmtDuration, fmtShort, dayParts, localHint, tzLabel, nextWeekly, safeUrl, zonedToDate, dateToZonedLocal } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { TYPE_LABEL, MEETING_TYPES } from '../data.js';
import { pageHead, pinButton, isPinned } from '../ui.js';
import { LANG } from '../i18n.js';
import { loadDaily, verseWeekCard, meditationDayCard } from './daily.js';
import { kindOf, attachPicker, uploadContent, attachmentsView } from '../attach.js';

const endOf = (m) => new Date(m.starts_at).getTime() + (m.duration_minutes || 180) * 60000;
const isUpcoming = (m) => endOf(m) > Date.now();

function fact(label, value) { return h('div', null, h('dt', null, label), h('dd', null, value)); }

export function weeklyCard() {
  const w = nextWeekly();
  const link = safeUrl(state.settings.weekly_meet_link);
  const when = w ? fmtWhen(w.start) : null;
  const hint = w ? localHint(w.start) : null;
  return h('section', { class: 'weekly' + (w && w.live ? ' live-now' : ''), 'aria-label': 'Réunion hebdomadaire' },
    h('div', { class: 'weekly-top' }, h('span', { class: 'weekly-ico' }, icon('video')), h('div', null, h('div', { class: 'eyebrow' }, w && w.live ? 'En direct maintenant' : 'Notre rendez-vous de la semaine'),
      h('h2', null, 'Chaque samedi, 21 h – 23 h, sur Google Meet'))),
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
    h('h3', null, a.title), a.body ? h('div', { class: 'body' }, ...linkify(a.body)) : null,
    attachmentsView(a.attachments, 'content', { large: true, download: a.allow_download !== false }));
}

export function announcementForm(a, onDone) {
  const t = h('input', { type: 'text', id: 'an-t', maxlength: 160, required: true, value: a?.title || '' });
  const b = h('textarea', { id: 'an-b', maxlength: 5000, rows: 6 }, a?.body || '');
  const pin = h('input', { type: 'checkbox', id: 'an-p', checked: !!a?.pinned });
  const dl = h('input', { type: 'checkbox', id: 'an-dl', checked: a ? a.allow_download !== false : true });
  const keep = [...(a?.attachments || [])];
  const keepBox = h('div', { class: 'att-chips' });
  const paintKeep = () => keepBox.replaceChildren(...keep.map((x, i) => h('span', { class: 'att-chip' }, icon('paperclip'), h('span', { class: 'grow ell' }, x.name),
    h('button', { type: 'button', class: 'icon-btn xs', 'aria-label': `Retirer ${x.name}`, onclick: () => { keep.splice(i, 1); paintKeep(); } }, icon('x')))));
  paintKeep();
  const picker = attachPicker({ big: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Publier');
  const form = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'an-t' }, 'Titre *'), t),
    h('div', { class: 'field' }, h('label', { for: 'an-b' }, 'Message'), b),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Photo, PDF ou Word (facultatif)'), keepBox, picker.node),
    h('label', { class: 'check' }, pin, 'Épingler en haut de la liste'),
    h('label', { class: 'check' }, dl, 'Les membres peuvent télécharger les fichiers'), err, h('div', { class: 'row end' }, save));
  const close = openModal(a ? 'Modifier l\'annonce' : 'Nouvelle annonce', form, { wide: true });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    if (!t.value.trim()) { err.textContent = 'Le titre est obligatoire.'; return; }
    if (keep.length + picker.files().length > 3) { err.textContent = '3 fichiers au maximum.'; return; }
    try {
      await busy(save, async () => {
        const added = picker.files().length ? await uploadContent('ann', picker.files()) : [];
        const row = { title: t.value.trim(), body: b.value.trim(), pinned: pin.checked, attachments: [...keep, ...added], allow_download: dl.checked }; if (a) row.id = a.id;
        await api.saveAnnouncement(row);
      });
      toast('Annonce publiée'); close(); onDone();
    } catch (x) { err.textContent = x.message; }
  });
}
const sortAnn = (list) => [...list].sort((x, y) => (isPinned('announcement', y.id) - isPinned('announcement', x.id)) || (y.pinned - x.pinned) || (new Date(y.created_at) - new Date(x.created_at)));

export function whatsappCard({ big = false, onChange } = {}) {
  const link = safeUrl(state.settings.whatsapp_link, 'https://chat.whatsapp.com/');
  const admin = can('settings');
  return h('section', { class: 'wa-card' + (big ? ' big' : '') },
    h('span', { class: 'wa-ico' }, icon('whatsapp')),
    h('div', { class: 'grow' }, h('h3', null, 'Groupe WhatsApp de l\'École'), h('p', { class: 'small' }, link ? 'Rappels, partages et encouragements entre frères et sœurs.' : admin ? 'Le lien n\'est pas encore enregistré. Ajoute-le ici, en un clic.' : 'Le lien sera bientôt disponible.')),
    h('div', { class: 'wa-actions' },
      link ? h('a', { class: 'btn wa', href: link, target: '_blank', rel: 'noopener noreferrer' }, 'Rejoindre le groupe') : null,
      admin ? h('button', { class: 'btn sm ghost light', type: 'button', onclick: () => whatsappForm(onChange) }, icon('edit'), link ? 'Modifier le lien' : 'Ajouter le lien') : null));
}
/** Formulaire direct (sans passer par Administration) pour le lien du groupe WhatsApp. */
export function whatsappForm(onDone) {
  const inp = h('input', { type: 'url', id: 'wa-l', value: state.settings.whatsapp_link || '', placeholder: 'https://chat.whatsapp.com/…' });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer');
  const f = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'wa-l' }, 'Lien d\'invitation du groupe'), inp,
      h('span', { class: 'hint' }, 'Dans WhatsApp : ouvre le groupe › touche son nom › « Inviter via un lien » › « Copier le lien », puis colle-le ici.')),
    err, h('div', { class: 'row end' }, save));
  const close = openModal('Lien du groupe WhatsApp', f);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    const v = inp.value.trim();
    if (v && !safeUrl(v, 'https://chat.whatsapp.com/')) { err.textContent = 'Le lien doit commencer par https://chat.whatsapp.com/'; return; }
    try { await busy(save, () => api.saveSetting('whatsapp_link', v)); state.settings = { ...state.settings, whatsapp_link: v }; toast('Lien enregistré : tous les membres le voient'); close(); onDone && onDone(); }
    catch (x) { err.textContent = x.message; }
  });
}

const VERSES = [
  ['Que votre lumière brille ainsi devant les hommes, afin qu\'ils voient vos bonnes œuvres, et qu\'ils glorifient votre Père qui est dans les cieux.', 'Matthieu 5:16'],
  ['Ta parole est une lampe à mes pieds, et une lumière sur mon sentier.', 'Psaume 119:105'],
  ['L\'Éternel est ma lumière et mon salut : de qui aurais-je crainte ?', 'Psaume 27:1'],
  ['Je suis la lumière du monde ; celui qui me suit ne marchera pas dans les ténèbres, mais il aura la lumière de la vie.', 'Jean 8:12'],
  ['Voici, qu\'il est agréable, qu\'il est doux pour des frères de demeurer ensemble !', 'Psaume 133:1'],
  ['Portez les fardeaux les uns des autres, et vous accomplirez ainsi la loi de Christ.', 'Galates 6:2'],
  ['Le sentier des justes est comme la lumière resplendissante, dont l\'éclat va croissant jusqu\'au milieu du jour.', 'Proverbes 4:18'],
  ['Lève-toi, sois éclairée, car ta lumière arrive, et la gloire de l\'Éternel se lève sur toi.', 'Ésaïe 60:1'],
  ['Car tu es ma lumière, ô Éternel ! L\'Éternel éclaire mes ténèbres.', '2 Samuel 22:29'],
  ['Marchez comme des enfants de lumière ! Car le fruit de la lumière consiste en toute sorte de bonté, de justice et de vérité.', 'Éphésiens 5:8-9'],
  ['Approchons-nous donc avec assurance du trône de la grâce.', 'Hébreux 4:16'],
  ['Je puis tout par celui qui me fortifie.', 'Philippiens 4:13'],
];
/* Mêmes versets en anglais (King James), dans le même ordre. */
const VERSES_EN = [
  ['Let your light so shine before men, that they may see your good works, and glorify your Father which is in heaven.', 'Matthew 5:16'],
  ['Thy word is a lamp unto my feet, and a light unto my path.', 'Psalm 119:105'],
  ['The LORD is my light and my salvation; whom shall I fear?', 'Psalm 27:1'],
  ['I am the light of the world: he that followeth me shall not walk in darkness, but shall have the light of life.', 'John 8:12'],
  ['Behold, how good and how pleasant it is for brethren to dwell together in unity!', 'Psalm 133:1'],
  ['Bear ye one another\'s burdens, and so fulfil the law of Christ.', 'Galatians 6:2'],
  ['But the path of the just is as the shining light, that shineth more and more unto the perfect day.', 'Proverbs 4:18'],
  ['Arise, shine; for thy light is come, and the glory of the LORD is risen upon thee.', 'Isaiah 60:1'],
  ['For thou art my lamp, O LORD: and the LORD will lighten my darkness.', '2 Samuel 22:29'],
  ['Walk as children of light: for the fruit of the Spirit is in all goodness and righteousness and truth.', 'Ephesians 5:8-9'],
  ['Let us therefore come boldly unto the throne of grace.', 'Hebrews 4:16'],
  ['I can do all things through Christ which strengtheneth me.', 'Philippians 4:13'],
];
export const verseOfDay = () => (LANG === 'en' ? VERSES_EN : VERSES)[Math.floor(Date.now() / 864e5) % VERSES.length];
const greet = () => { const hr = new Date().getHours(); return hr < 5 ? 'Bonne nuit' : hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir'; };

/* ---------------- vues ---------------- */
export async function homeView(ctx) {
  const [meetings, anns, lib, daily] = await Promise.all([api.listMeetings(), api.listAnnouncements(), api.listLibrary().catch(() => []), loadDaily()]);
  const upcoming = meetings.filter(isUpcoming).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const lastAnn = sortAnn(anns)[0];
  const posts = lib.filter((i) => i.kind === 'file' || i.kind === 'link');
  const who = state.me.prenoms ? state.me.prenoms.split(' ')[0] : 'bien-aimé(e)';
  const [vt, vr] = verseOfDay();
  const w = nextWeekly();
  const nextM = upcoming[0];
  const nextTxt = nextM ? (() => { const d = new Date(nextM.starts_at), p = dayParts(d); return `${p.day} ${p.mon} · ${fmtWhen(d).time}`; })() : w ? `Samedi · ${fmtWhen(w.start).time}` : 'Rien de prévu';

  const thumb = h('span', { class: 'tile-thumb', 'aria-hidden': 'true' });
  const img = posts.find((p) => p.kind === 'file' && kindOf(p.mime) === 'image');
  if (img) api.fileUrl('library', img.storage_path).then((u) => thumb.append(h('img', { src: u, alt: '' }))).catch(() => {});

  const tile = (href, tone, ic, label, big, small, extra) => h('a', { class: `tile ${tone}`, href },
    h('span', { class: 'tile-ico' }, icon(ic)), extra || null,
    h('span', { class: 'tile-label' }, label), h('span', { class: 'tile-big' }, big), h('span', { class: 'tile-small' }, small));

  return h('div', { class: 'stack lg home' },
    h('section', { class: 'hello' },
      h('div', { class: 'hello-txt' }, h('p', { class: 'eyebrow' }, `${greet()} ${who}`), h('h1', null, 'Que ta lumière brille aujourd\'hui'),
        h('blockquote', { class: 'verse-card' }, h('p', null, LANG === 'en' ? `“${vt}”` : `« ${vt} »`), h('cite', null, vr))),
      h('span', { class: 'hello-sun', 'aria-hidden': 'true' })),
    h('nav', { class: 'tiles', 'aria-label': 'L\'essentiel' },
      tile('#/reunions', 't-blue', 'calendar', 'Réunions', upcoming.length ? `${upcoming.length} prévue${upcoming.length > 1 ? 's' : ''}` : 'Samedi soir', nextTxt),
      tile('#/annonces', 't-coral', 'megaphone', 'Dernière annonce', lastAnn ? lastAnn.title : 'Aucune', lastAnn ? fmtShort(lastAnn.created_at) : 'Pour l\'instant'),
      tile('#/posts', 't-green', 'image', 'Posts', posts.length ? `${posts.length} publication${posts.length > 1 ? 's' : ''}` : 'Bientôt', 'Photos, vidéos, documents', img ? thumb : null)),
    meditationDayCard(daily.meditation_day, ctx.rerender),
    h('div', { class: 'quick-row' },
      h('a', { class: 'quick t-blue', href: '#/bible' }, h('span', { class: 'quick-ico' }, icon('book')), h('span', null, h('strong', null, 'La Bible'), h('small', null, 'Segond 1910 · King James'))),
      h('a', { class: 'quick t-green', href: '#/meditations' }, h('span', { class: 'quick-ico' }, icon('feather')), h('span', null, h('strong', null, 'Mes méditations'), h('small', null, 'Écrire, partager, exporter')))),
    verseWeekCard(daily.verse_week, ctx.rerender),
    weeklyCard(),
    whatsappCard({ onChange: ctx.rerender }));
}

export async function meetingsView(ctx) {
  const root = h('div', { class: 'stack lg' });
  const meetings = await api.listMeetings();
  const up = meetings.filter(isUpcoming).sort((a, b) => (isPinned('meeting', b.id) - isPinned('meeting', a.id)) || (new Date(a.starts_at) - new Date(b.starts_at))), past = meetings.filter((m) => !isUpcoming(m)).reverse();
  const refresh = () => ctx.rerender();
  root.append(pageHead('Réunions programmées', `Se rassembler pour prier, apprendre et louer. Heures : ${tzLabel()}.`,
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
    pageHead('Annonces', 'Les nouvelles de la famille, à ne pas manquer.', can('announcements') ? h('button', { class: 'btn primary', type: 'button', onclick: () => announcementForm(null, ctx.rerender) }, icon('plus'), 'Nouvelle annonce') : null),
    anns.length ? h('div', { class: 'stack' }, anns.map((a) => announcementCard(a, ctx.rerender))) : empty('Aucune annonce pour le moment.'),
    whatsappCard({ onChange: ctx.rerender }));
}
