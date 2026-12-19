import { linkify, h, icon, openModal, toast, confirmBox, loading, empty, errorBox, busy, fmtWhen, fmtDuration, fmtShort, dayParts, localHint, tzLabel, nextWeekly, safeUrl, zonedToDate, dateToZonedLocal } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { TYPE_LABEL, MEETING_TYPES } from '../data.js';
import { pageHead, pinButton, isPinned } from '../ui.js';
import { LANG } from '../i18n.js';
import { openVerseImage } from '../verse-image.js';
import { isStandalone, permission, device, canPromptInstall, promptInstall, enablePush, pushSupported } from '../push.js';
import { iphoneGuide, androidGuide, computerGuide } from './install.js';
import { loadDaily, verseWeekTools, meditationDayCard } from './daily.js';
import { kindOf, attachPicker, uploadContent, attachmentsView } from '../attach.js';
import { peoplePicker } from './groups.js';
import { podcastShelf } from './podcasts.js';

const endOf = (m) => new Date(m.starts_at).getTime() + (m.duration_minutes || 180) * 60000;
const isUpcoming = (m) => endOf(m) > Date.now();

function fact(label, value) { return h('div', null, h('dt', null, label), h('dd', null, value)); }

/* Rendez-vous du samedi : le lien vient des Réglages, ou d'une réunion programmée ce jour-là. */
export function weeklyCard(meetings = [], onMeetings = false) {
  const w = nextWeekly();
  const when = w ? fmtWhen(w.start) : null;
  const hint = w ? localHint(w.start) : null;
  const same = w ? meetings.find((m) => safeUrl(m.link) && Math.abs(new Date(m.starts_at) - w.start) < 4 * 3600e3) : null;
  const link = (same && safeUrl(same.link)) || safeUrl(state.settings.weekly_meet_link);
  const toMeetings = onMeetings ? null : h('a', { class: 'btn ghost sm', href: '#/reunions' }, icon('calendar'), 'Voir les réunions');
  return h('section', { class: 'weekly' + (w && w.live ? ' live-now' : '') + (link ? ' has-link' : ''), 'aria-label': 'Réunion hebdomadaire' },
    h('div', { class: 'weekly-top' }, h('span', { class: 'weekly-ico' }, icon('video')), h('div', null, h('div', { class: 'eyebrow' }, w && w.live ? 'En direct maintenant' : 'Notre rendez-vous de la semaine'),
      h('h2', null, 'Chaque samedi, 21 h – 23 h, sur Google Meet'))),
    w ? h('p', null, w.live ? h('span', { class: 'live' }, 'En cours · ') : 'Prochaine : ', h('strong', null, `${when.date} à ${when.time}`),
        hint ? h('span', { class: 'muted' }, ` (chez toi : ${hint})`) : null) : null,
    h('div', { class: 'row wrap' },
      link ? h('span', { class: 'pill ok' }, icon('check'), 'Lien communiqué') : h('a', { class: 'pill', href: '#/reunions' }, icon('clock'), 'Lien Meet bientôt communiqué'),
      link ? h('a', { class: 'btn primary', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('video'), 'Rejoindre sur Meet') : null,
      toMeetings),
    h('span', { class: 'hint' }, `Heures affichées : ${tzLabel()}`));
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
      m.audience === 'custom' ? h('span', { class: 'pill aud-pill' }, icon('users'), can('meetings') ? 'Réservée aux personnes choisies' : 'Tu fais partie des invités') : null,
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

/* Qui voit la réunion : tous les membres, ou des personnes, commissions et groupes choisis. */
function audienceField(m) {
  let mode = m && m.audience === 'custom' ? 'custom' : 'all';
  let picker = null; const groupSel = new Set();
  const pane = h('div', { class: 'stack sm aud-pane', hidden: mode !== 'custom' });
  const loadPane = async () => {
    if (pane.dataset.ready) return; pane.dataset.ready = '1';
    pane.replaceChildren(loading());
    const [dir, groups, cur] = await Promise.all([api.directory().catch(() => []), api.listAudienceGroups().catch(() => []), m ? api.getMeetingAudience(m.id).catch(() => null) : null]);
    (cur?.groups || []).forEach((g) => groupSel.add(`${g.kind}:${g.ref}`));
    picker = peoplePicker(dir, new Set(), cur?.users || []);
    const gbox = (kind, title) => {
      const list = groups.filter((g) => g.kind === kind);
      if (!list.length) return null;
      return h('div', { class: 'stack sm' }, h('strong', null, title), h('div', { class: 'checklist' }, list.map((g) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: groupSel.has(`${g.kind}:${g.ref}`), onchange: (ev) => { const k = `${g.kind}:${g.ref}`; ev.target.checked ? groupSel.add(k) : groupSel.delete(k); } }),
        h('span', null, g.name, h('span', { class: 'muted small' }, ` · ${g.members} membre${g.members > 1 ? 's' : ''}`))))));
    };
    pane.replaceChildren(gbox('commission', 'Commissions'), gbox('mgroup', 'Groupes'), h('strong', null, 'Membres'), picker.node);
  };
  const radio = (v, label, hint) => h('label', { class: 'check aud-opt' }, h('input', { type: 'radio', name: 'mt-aud', value: v, checked: mode === v, onchange: () => { mode = v; pane.hidden = v !== 'custom'; if (v === 'custom') loadPane(); } }),
    h('span', null, h('strong', null, label), h('div', { class: 'muted small' }, hint)));
  if (mode === 'custom') loadPane();
  return {
    node: h('fieldset', { class: 'field aud' }, h('legend', { class: 'lbl' }, 'Qui peut voir cette réunion ?'),
      radio('all', 'Tous les membres de l\'École des Lumières', 'Tout le monde la voit et reçoit les rappels.'),
      radio('custom', 'Seulement certaines personnes', 'Choisis des membres, des commissions ou des groupes. Les autres ne la verront pas.'), pane),
    value: () => ({ audience: mode, users: mode === 'custom' && picker ? picker.selected() : [],
      groups: mode === 'custom' ? [...groupSel].map((k) => { const i = k.indexOf(':'); return { kind: k.slice(0, i), ref: k.slice(i + 1) }; }) : [] }),
  };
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
  const aud = audienceField(m);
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
    aud.node,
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
    const a = aud.value();
    if (a.audience === 'custom' && !a.users.length && !a.groups.length) { err.textContent = 'Choisis au moins une personne ou un groupe, ou bien « Tous les membres ».'; return; }
    row.audience = a.audience;
    const who = a.audience === 'all' ? 'Tous les membres la verront.' : 'Seules les personnes choisies la verront.';
    if (!(await confirmBox(e ? `Enregistrer les modifications de cette réunion ? ${who}` : `Programmer cette réunion ? ${who}`, e ? 'Enregistrer' : 'Programmer'))) return;
    try {
      await busy(save, async () => {
        const saved = await api.saveMeeting(row);
        await api.setMeetingAudience(saved.id, a.audience, a.users, a.groups, !e);
      });
      toast('Réunion enregistrée'); close(); onDone();
    } catch (x) { err.textContent = x.message; }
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
    if (!(await confirmBox(a ? 'Enregistrer les modifications de cette annonce ?' : 'Publier cette annonce ? Tous les membres la verront.', a ? 'Enregistrer' : 'Publier'))) return;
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

/* Versets sur la vie de disciple de Jésus, affichés au hasard quand aucun verset de la semaine n'est publié.
   Segond 1910 et King James, dans le même ordre. */
const VERSES = [
  ['Si vous demeurez dans ma parole, vous êtes vraiment mes disciples ; vous connaîtrez la vérité, et la vérité vous affranchira.', 'Jean 8:31-32'],
  ['À ceci tous connaîtront que vous êtes mes disciples, si vous avez de l\'amour les uns pour les autres.', 'Jean 13:35'],
  ['Si vous portez beaucoup de fruit, c\'est ainsi que mon Père sera glorifié, et que vous serez mes disciples.', 'Jean 15:8'],
  ['Si quelqu\'un veut venir après moi, qu\'il renonce à lui-même, qu\'il se charge chaque jour de sa croix, et qu\'il me suive.', 'Luc 9:23'],
  ['Allez, faites de toutes les nations des disciples… Et voici, je suis avec vous tous les jours, jusqu\'à la fin du monde.', 'Matthieu 28:19-20'],
  ['Que votre lumière luise ainsi devant les hommes, afin qu\'ils voient vos bonnes œuvres, et qu\'ils glorifient votre Père qui est dans les cieux.', 'Matthieu 5:16'],
  ['Si vous m\'aimez, gardez mes commandements.', 'Jean 14:15'],
  ['Ne vous conformez pas au siècle présent, mais soyez transformés par le renouvellement de l\'intelligence.', 'Romains 12:2'],
  ['Quoi que vous fassiez, en parole ou en œuvre, faites tout au nom du Seigneur Jésus, en rendant par lui des actions de grâces à Dieu le Père.', 'Colossiens 3:17'],
  ['Ce n\'est plus moi qui vis, c\'est Christ qui vit en moi.', 'Galates 2:20'],
  ['Celui qui dit qu\'il demeure en lui doit marcher aussi comme il a marché lui-même.', '1 Jean 2:6'],
  ['Mettez en pratique la parole, et ne vous bornez pas à l\'écouter.', 'Jacques 1:22'],
  ['Ce que l\'Éternel demande de toi, c\'est que tu pratiques la justice, que tu aimes la miséricorde, et que tu marches humblement avec ton Dieu.', 'Michée 6:8'],
  ['Cherchez premièrement le royaume et la justice de Dieu ; et toutes ces choses vous seront données par-dessus.', 'Matthieu 6:33'],
  ['Mes frères bien-aimés, soyez fermes, inébranlables, travaillant de mieux en mieux à l\'œuvre du Seigneur.', '1 Corinthiens 15:58'],
  ['Christ aussi a souffert pour vous, vous laissant un exemple, afin que vous suiviez ses traces.', '1 Pierre 2:21'],
  ['Quiconque entend ces paroles que je dis et les met en pratique sera semblable à un homme prudent qui a bâti sa maison sur le roc.', 'Matthieu 7:24'],
];
const VERSES_EN = [
  ['If ye continue in my word, then are ye my disciples indeed; and ye shall know the truth, and the truth shall make you free.', 'John 8:31-32'],
  ['By this shall all men know that ye are my disciples, if ye have love one to another.', 'John 13:35'],
  ['Herein is my Father glorified, that ye bear much fruit; so shall ye be my disciples.', 'John 15:8'],
  ['If any man will come after me, let him deny himself, and take up his cross daily, and follow me.', 'Luke 9:23'],
  ['Go ye therefore, and teach all nations… and, lo, I am with you always, even unto the end of the world.', 'Matthew 28:19-20'],
  ['Let your light so shine before men, that they may see your good works, and glorify your Father which is in heaven.', 'Matthew 5:16'],
  ['If ye love me, keep my commandments.', 'John 14:15'],
  ['And be not conformed to this world: but be ye transformed by the renewing of your mind.', 'Romans 12:2'],
  ['And whatsoever ye do in word or deed, do all in the name of the Lord Jesus, giving thanks to God and the Father by him.', 'Colossians 3:17'],
  ['Nevertheless I live; yet not I, but Christ liveth in me.', 'Galatians 2:20'],
  ['He that saith he abideth in him ought himself also so to walk, even as he walked.', '1 John 2:6'],
  ['But be ye doers of the word, and not hearers only.', 'James 1:22'],
  ['What doth the LORD require of thee, but to do justly, and to love mercy, and to walk humbly with thy God?', 'Micah 6:8'],
  ['But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.', 'Matthew 6:33'],
  ['My beloved brethren, be ye stedfast, unmoveable, always abounding in the work of the Lord.', '1 Corinthians 15:58'],
  ['Christ also suffered for us, leaving us an example, that ye should follow his steps.', '1 Peter 2:21'],
  ['Whosoever heareth these sayings of mine, and doeth them, I will liken him unto a wise man, which built his house upon a rock.', 'Matthew 7:24'],
];
export const dailyVerse = () => { const d = Math.floor(Date.now() / 864e5); return (LANG === 'en' ? VERSES_EN : VERSES)[d % VERSES.length]; };
const randomVerse = () => { const i = Math.floor(Math.random() * VERSES.length); return (LANG === 'en' ? VERSES_EN : VERSES)[i]; };
const greet = () => { const hr = new Date().getHours(); return hr < 5 ? 'Bonne nuit' : hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir'; };

/* Bandeau « installe l'application », tant que ce n'est pas fait (et qu'on ne l'a pas fermé). */
/* Bandeau d'installation : il reste tant que l'application n'est pas installée (demande de Fabien). */
function installBanner(compact = false) {
  const standalone = isStandalone();
  if (standalone && (permission() === 'granted' || !pushSupported())) return null;
  const KEY = 'edl-push-hide';
  if (standalone) {
    try { if (+localStorage.getItem(KEY) > Date.now()) return null; } catch { /* */ }
    const on = h('button', { class: 'btn ib-btn', type: 'button', onclick: () => busy(on, async () => { try { await enablePush(); toast('Notifications activées 🙏'); el.remove(); } catch (e) { toast(e.message, true); } }) }, icon('bell'), 'Activer');
    const el = h('section', { class: 'install-banner' }, h('div', { class: 'ib-head' }, h('span', { class: 'ib-ico' }, icon('bell')),
      h('div', { class: 'grow' }, h('strong', null, 'Active les notifications'), h('span', null, 'Pour être prévenu(e) des messages, des réunions et des nouveautés.')), on,
      h('button', { class: 'icon-btn sm ib-x', type: 'button', 'aria-label': 'Plus tard', onclick: () => { try { localStorage.setItem(KEY, String(Date.now() + 7 * 864e5)); } catch { /* */ } el.remove(); } }, icon('x'))));
    return el;
  }
  const kind = device.kind, guide = { iphone: iphoneGuide, android: androidGuide, computer: computerGuide }[kind];
  const short = {
    iphone: ['Ouvre le site dans Safari', 'Touche Partager (carré avec une flèche)', 'Touche « Sur l\'écran d\'accueil » puis « Ajouter »'],
    android: ['Ouvre le site dans Chrome', 'Touche ⋮ en haut à droite', 'Touche « Installer l\'application » ou « Ajouter à l\'écran d\'accueil »'],
    computer: ['Ouvre le site dans Chrome ou Edge', 'Clique sur l\'icône d\'installation dans la barre d\'adresse', 'Confirme avec « Installer »'],
  }[kind];
  const label = { iphone: 'sur ton iPhone', android: 'sur ton téléphone', computer: 'sur ton ordinateur' }[kind];
  const openGuide = () => openModal('Installer l\'application', h('div', { class: 'stack' }, guide(), h('a', { class: 'btn ghost sm', href: '#/installer' }, 'Autre appareil et notifications')));
  const go = h('button', { class: 'btn ib-btn', type: 'button', onclick: async () => {
    if (canPromptInstall()) { const r = await promptInstall(); if (r === true) { toast('Application installée 🙏'); return; } }
    openGuide();
  } }, icon('download'), canPromptInstall() ? 'Installer maintenant' : 'Voir les étapes');
  if (compact) return h('section', { class: 'install-banner ib-compact' },
    h('div', { class: 'ib-head' }, h('span', { class: 'ib-ico' }, icon('download')),
      h('div', { class: 'grow' }, h('strong', null, `Installe l'application ${label}`), h('span', null, 'Icône sur l\'écran d\'accueil et notifications.')), go));
  return h('section', { class: 'install-banner' },
    h('div', { class: 'ib-head' }, h('span', { class: 'ib-ico' }, icon('download')),
      h('div', { class: 'grow' }, h('strong', null, `Installe l'application ${label}`), h('span', null, 'Une icône sur ton écran d\'accueil, et les notifications des messages et des réunions.'))),
    h('ol', { class: 'ib-steps' }, short.map((t, i) => h('li', null, h('b', null, String(i + 1)), h('span', null, t)))),
    h('div', { class: 'ib-foot' }, go, h('a', { class: 'ib-link', href: '#/installer' }, 'Guide complet')));
}

/* Le verset d'en-tête change de couleurs chaque jour, avec une lumière qui bouge doucement. */
export const dayPalette = () => Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5) % 6;
export const heroLights = () => ['orb o1', 'orb o2', 'orb o3', 'sparkle s1', 'sparkle s2', 'sparkle s3', 'sparkle s4'].map((c) => h('span', { class: c, 'aria-hidden': 'true' }));

/* ---------------- vues ---------------- */
export async function homeView(ctx) {
  const [meetings, anns, lib, daily, pods] = await Promise.all([api.listMeetings(), api.listAnnouncements(), api.listLibrary().catch(() => []), loadDaily(), api.listPodcasts().catch(() => [])]);
  const upcoming = meetings.filter(isUpcoming).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const lastAnn = sortAnn(anns)[0];
  const posts = lib.filter((i) => i.kind === 'file' || i.kind === 'link');
  const who = state.me.prenoms ? state.me.prenoms.split(' ')[0] : 'bien-aimé(e)';
  const vw = daily.verse_week && daily.verse_week.body ? daily.verse_week : null;
  const [vt, vr] = vw ? [vw.body, vw.reference] : randomVerse();
  const w = nextWeekly();
  const nextM = upcoming[0];
  const nextTxt = nextM ? (() => { const d = new Date(nextM.starts_at), p = dayParts(d); return `${p.day} ${p.mon} · ${fmtWhen(d).time}`; })() : w ? `Samedi · ${fmtWhen(w.start).time}` : 'Rien de prévu';

  // Prochain rendez-vous : la prochaine réunion programmée, ou le rendez-vous du samedi.
  const wLink = w ? ((upcoming.find((m) => safeUrl(m.link) && Math.abs(new Date(m.starts_at) - w.start) < 4 * 3600e3) || {}).link || state.settings.weekly_meet_link) : null;
  const nextItem = nextM && (!w || new Date(nextM.starts_at) <= w.start)
    ? { d: new Date(nextM.starts_at), title: nextM.title || 'Réunion', link: safeUrl(nextM.link), live: new Date(nextM.starts_at) <= new Date() }
    : w ? { d: w.start, title: 'Rendez-vous du samedi sur Meet', link: safeUrl(wLink), live: !!w.live } : null;
  const nextCard = nextItem ? (() => {
    const p = dayParts(nextItem.d), t = fmtWhen(nextItem.d);
    return h('section', { class: 'hm-next' + (nextItem.live ? ' live' : ''), 'aria-label': 'Prochain rendez-vous' },
      h('div', { class: 'datebox', 'aria-hidden': 'true' }, h('b', null, p.day), h('span', null, p.mon)),
      h('a', { class: 'grow hm-next-txt', href: '#/reunions' },
        h('span', { class: 'hm-eyebrow' }, nextItem.live ? 'En cours maintenant' : 'Prochain rendez-vous'),
        h('strong', null, nextItem.title), h('span', { class: 'muted small' }, `${p.day} ${p.mon} · ${t.time}`)),
      nextItem.link ? h('a', { class: 'btn primary sm', href: nextItem.link, target: '_blank', rel: 'noopener noreferrer' }, icon('video'), 'Rejoindre') : null);
  })() : null;

  // Raccourcis : une seule rangée d'icônes au lieu de grandes cartes.
  const wa = safeUrl(state.settings.whatsapp_link);
  const sc = (href, tone, ic, label, badge, ext) => h('a', { class: `hm-sc ${tone}`, href, ...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {}) },
    h('span', { class: 'hm-sc-ico' }, icon(ic), badge ? h('span', { class: 'hm-sc-dot', 'aria-hidden': 'true' }) : null), h('span', { class: 'hm-sc-lbl' }, label));
  const annFresh = lastAnn && Date.now() - new Date(lastAnn.created_at) < 3 * 864e5;
  const shortcuts = h('nav', { class: 'hm-shortcuts', 'aria-label': 'Raccourcis' },
    sc('#/reunions', 't-blue', 'calendar', 'Réunions', upcoming.length > 0),
    sc('#/annonces', 't-coral', 'megaphone', 'Annonces', annFresh),
    sc('#/posts', 't-green', 'image', 'Posts'),
    sc('#/bible', 't-violet', 'book', 'Bible'),
    sc('#/meditations', 't-gold', 'feather', 'Méditations'),
    wa ? sc(wa, 't-wa', 'whatsapp', 'WhatsApp', false, true) : null);

  const annLine = annFresh ? h('a', { class: 'hm-ann', href: '#/annonces' }, h('span', { class: 'hm-ann-ico' }, icon('megaphone')),
    h('span', { class: 'grow' }, h('span', { class: 'hm-eyebrow' }, 'Nouvelle annonce'), h('strong', { class: 'ell' }, lastAnn.title)), icon('chevron')) : null;

  const md = daily.meditation_day;
  const mdLine = md && md.body ? h('a', { class: 'hm-md', href: '#/meditation-du-jour' }, h('span', { class: 'hm-md-ico' }, icon('feather')),
    h('span', { class: 'grow' }, h('span', { class: 'hm-eyebrow' }, 'Méditation du jour'), h('strong', { class: 'ell' }, md.title || 'Méditation')), h('span', { class: 'hm-md-cta' }, 'Lire')) : meditationDayCard(md, ctx.rerender);

  const tools = verseWeekTools(vw, ctx.rerender);
  const toolsWrap = tools ? h('div', { class: 'vc-more', hidden: true }, tools) : null;
  const openImg = () => openVerseImage({ text: vt, ref: vr, label: vw ? 'Verset de la semaine' : 'Verset du jour', download: vw ? vw.allow_download !== false : true });

  return h('div', { class: 'stack home hm2' },
    h('section', { class: `hello hm-hello pal-${dayPalette()}` }, ...heroLights().slice(0, 4),
      h('div', { class: 'hello-txt' }, h('p', { class: 'eyebrow' }, `${greet()} ${who}`),
        h('blockquote', { class: 'verse-card hm-verse' + (vw ? ' is-week' : '') },
          h('div', { class: 'vc-open', role: 'button', tabindex: '0', 'aria-label': 'Afficher le verset en image', onclick: openImg, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openImg(); } } },
            h('p', null, LANG === 'en' ? `“${vt}”` : `« ${vt} »`)),
          h('div', { class: 'hm-verse-foot' }, h('cite', null, vw ? `${vr} · verset de la semaine` : vr),
            h('button', { type: 'button', class: 'hm-vbtn', 'aria-label': 'Voir en image', title: 'Voir en image', onclick: openImg }, icon('image')),
            toolsWrap ? h('button', { type: 'button', class: 'hm-vbtn', 'aria-label': 'Plus d\'options', title: 'Plus d\'options', onclick: () => { toolsWrap.hidden = !toolsWrap.hidden; } }, icon('dots')) : null),
          toolsWrap))),
    installBanner(true),
    shortcuts,
    nextCard,
    mdLine,
    annLine,
    pods.length ? h('section', { class: 'stack home-pods' },
      h('div', { class: 'row between' }, h('h2', { class: 'section-label' }, 'Podcasts'), h('a', { href: '#/podcasts' }, 'Tout voir')),
      podcastShelf(pods.slice(0, 8))) : null);
}

export async function meetingsView(ctx) {
  const root = h('div', { class: 'stack lg' });
  const meetings = await api.listMeetings();
  const up = meetings.filter(isUpcoming).sort((a, b) => (isPinned('meeting', b.id) - isPinned('meeting', a.id)) || (new Date(a.starts_at) - new Date(b.starts_at))), past = meetings.filter((m) => !isUpcoming(m)).reverse();
  const refresh = () => ctx.rerender();
  root.append(pageHead('Réunions programmées', `Se rassembler pour prier, apprendre et louer. Heures : ${tzLabel()}.`,
    can('meetings') ? h('button', { class: 'btn primary', type: 'button', onclick: () => meetingForm(null, refresh) }, icon('plus'), 'Programmer') : null),
    weeklyCard(up, true),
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
