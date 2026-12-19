import { LOCALE } from '../i18n.js';
import { h, icon, toast, busy, openModal, fmtShort, empty, confirmBox, scrollToTop } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead, backButton } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { attachPicker, uploadContent, attachmentsView } from '../attach.js';
import { exportWord, exportPdf } from '../export-doc.js';

/** Choisir un verset à insérer. Remplacé par la Bible intégrée quand elle est chargée. */
export let pickVerse = (done) => {
  const ref = h('input', { id: 'pv-r', placeholder: 'Ex. Jean 3:16' });
  const txt = h('textarea', { id: 'pv-t', rows: 4, placeholder: 'Texte du verset' });
  const close = openModal('Ajouter un verset', h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'pv-r' }, 'Référence'), ref), h('div', { class: 'field' }, h('label', { for: 'pv-t' }, 'Texte'), txt),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { if (txt.value.trim()) { done({ text: txt.value.trim(), ref: ref.value.trim() }); close(); } } }, 'Insérer'))));
};
export const setVersePicker = (fn) => { pickVerse = fn; };

const byKind = (rows) => Object.fromEntries(rows.map((r) => [r.kind, r]));
export async function loadDaily() { try { return byKind(await api.listDaily()); } catch { return {}; } }

export function exportButtons(doc, allowed) {
  if (!allowed) return h('span', { class: 'muted small no-dl' }, icon('lock'), 'Téléchargement désactivé');
  return h('div', { class: 'row' },
    h('button', { class: 'btn xs', type: 'button', onclick: () => exportPdf(doc) }, icon('download'), 'PDF'),
    h('button', { class: 'btn xs', type: 'button', onclick: () => exportWord(doc) }, icon('download'), 'Word'));
}

/* ------------------------- verset de la semaine ------------------------- */
export function verseWeekCard(v, onChange) {
  const admin = can('daily');
  if (!v || !v.body) return admin ? h('section', { class: 'vw-card empty-vw' }, h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, 'Verset de la semaine'), h('p', { class: 'muted' }, 'Pas encore publié.')),
    h('button', { class: 'btn sm primary', type: 'button', onclick: () => verseForm(v, onChange) }, icon('plus'), 'Publier')) : null;
  const doc = { title: 'Verset de la semaine', sub: v.reference, html: `<blockquote class="verse">${escapeHtml(v.body)}<br><span class="verse-ref">${escapeHtml(v.reference)}</span></blockquote>` };
  return h('section', { class: 'vw-card' },
    h('div', { class: 'vw-top' }, h('span', { class: 'eyebrow' }, icon('book'), ' Verset de la semaine'), admin ? h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Modifier le verset', onclick: () => verseForm(v, onChange) }, icon('edit')) : null),
    h('blockquote', { class: 'vw-text' }, `«\u00a0${v.body}\u00a0»`), h('div', { class: 'vw-ref' }, v.reference),
    attachmentsView(v.attachments, 'content', { large: true, download: v.allow_download !== false }),
    h('div', { class: 'vw-foot' }, exportButtons(doc, v.allow_download !== false)));
}
/** Boutons sous le verset en haut de l'accueil : image jointe, téléchargement, modification (admins). */
export function verseWeekTools(v, onChange) {
  const admin = can('daily');
  if (!v) return admin ? h('div', { class: 'vc-tools' }, h('button', { class: 'btn xs', type: 'button', onclick: () => verseForm(null, onChange) }, icon('plus'), 'Publier le verset de la semaine')) : null;
  const doc = { title: 'Verset de la semaine', sub: v.reference, html: `<blockquote class="verse">${escapeHtml(v.body)}<br><span class="verse-ref">${escapeHtml(v.reference)}</span></blockquote>` };
  const dl = v.allow_download !== false;
  const hasAtt = (v.attachments || []).length > 0;
  return h('div', { class: 'vc-tools' },
    hasAtt ? h('div', { class: 'vc-att' }, attachmentsView(v.attachments, 'content', { download: dl })) : null,
    h('div', { class: 'row' }, dl ? exportButtons(doc, true) : null,
      admin ? h('button', { class: 'btn xs', type: 'button', onclick: () => verseForm(v, onChange) }, icon('edit'), 'Modifier') : null));
}
const escapeHtml = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function verseForm(v, onDone) {
  const ref = h('input', { id: 'vw-r', maxlength: 120, value: v?.reference || '', placeholder: 'Ex. Psaume 119:105' });
  const txt = h('textarea', { id: 'vw-t', rows: 4, maxlength: 4000, placeholder: 'Texte du verset' }, v?.body || '');
  const dl = h('input', { type: 'checkbox', id: 'vw-dl', checked: v ? v.allow_download !== false : true });
  const picker = attachPicker({ big: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const fromBible = h('button', { class: 'btn sm', type: 'button', onclick: () => pickVerse((x) => { txt.value = x.text; ref.value = x.ref; }) }, icon('book'), 'Choisir dans la Bible');
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    if (!txt.value.trim() || !ref.value.trim()) { err.textContent = 'Écris le verset et sa référence.'; return; }
    if (!(await confirmBox('Publier ce verset de la semaine ? Tous les membres le verront.', 'Publier'))) return;
    try {
      const att = picker.files().length ? await uploadContent('daily', picker.files()) : (v?.attachments || []);
      await api.saveDaily({ kind: 'verse_week', reference: ref.value.trim(), body: txt.value.trim(), attachments: att, allow_download: dl.checked, updated_at: new Date().toISOString(), updated_by: state.userId });
      close(); toast('Verset de la semaine publié'); onDone && onDone();
    } catch (e) { err.textContent = e.message; }
  }) }, 'Publier');
  const close = openModal('Verset de la semaine', h('div', { class: 'stack' }, fromBible,
    h('div', { class: 'field' }, h('label', { for: 'vw-r' }, 'Référence'), ref), h('div', { class: 'field' }, h('label', { for: 'vw-t' }, 'Texte'), txt),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Image (facultatif, remplace l\'ancienne)'), picker.node),
    h('label', { class: 'check' }, dl, 'Les membres peuvent le télécharger'), err, h('div', { class: 'row end' }, save)), { wide: true });
}

/* ------------------------- méditation du jour ------------------------- */
const MD_SEEN = 'edl-md-seen';
const mdKey = (m) => `${m.id || ''}:${m.updated_at || ''}`;
const mdSeen = (m) => { try { return localStorage.getItem(MD_SEEN) === mdKey(m); } catch { return false; } };
const mdMarkSeen = (m) => { try { localStorage.setItem(MD_SEEN, mdKey(m)); } catch {} };
const readMinutes = (txt) => Math.max(1, Math.round(txt.split(/\s+/).filter(Boolean).length / 200));
const longDate = (d) => new Date(d).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });

export function meditationDayCard(m, onChange) {
  const admin = can('daily');
  if (!m || !m.body) return admin ? h('a', { class: 'md-card empty-vw', href: '#/meditation-du-jour' }, h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, 'Méditation du jour'), h('p', { class: 'muted' }, 'Pas encore publiée. Touche ici pour l\'écrire.')), icon('chevron')) : null;
  const txt = richToText(m.body);
  const fresh = !mdSeen(m);
  return h('a', { class: 'md-hero' + (fresh ? ' fresh' : ''), href: '#/meditation-du-jour', 'aria-label': `Méditation du jour : ${m.title || 'Méditation'}. Lire la méditation.` },
    h('span', { class: 'md-glow', 'aria-hidden': 'true' }), h('span', { class: 'md-rays', 'aria-hidden': 'true' }),
    h('div', { class: 'md-top' },
      h('span', { class: 'md-pill' }, icon('feather'), 'Méditation du jour'),
      fresh ? h('span', { class: 'md-new' }, 'Nouveau') : h('span', { class: 'md-read' }, icon('check'), 'Lue')),
    h('div', { class: 'md-date' }, longDate(m.updated_at || Date.now())),
    h('h3', { class: 'md-title' }, m.title || 'Méditation'),
    m.reference ? h('div', { class: 'md-ref' }, icon('book'), m.reference) : null,
    h('p', { class: 'md-excerpt' }, txt.slice(0, 220) + (txt.length > 220 ? '…' : '')),
    h('div', { class: 'md-foot' },
      h('span', { class: 'md-cta' }, fresh ? 'Lire la méditation' : 'Relire la méditation', icon('chevron')),
      h('span', { class: 'md-time' }, icon('clock'), `${readMinutes(txt)} min de lecture`)));
}

export async function meditationDayView(ctx) {
  const d = await loadDaily(), m = d.meditation_day;
  const admin = can('daily');
  if (!m || !m.body) {
    return h('div', { class: 'stack lg' }, h('div', { class: 'row' }, backButton('#/accueil'), h('h1', null, 'Méditation du jour')),
      admin ? meditationEditor(null, ctx) : empty('La méditation du jour n\'est pas encore publiée. Reviens bientôt.'));
  }
  mdMarkSeen(m);
  const doc = { title: m.title || 'Méditation du jour', sub: [m.reference, `Publiée le ${fmtShort(m.updated_at)}`].filter(Boolean).join(' · '), html: m.body };
  const view = h('article', { class: 'reading md-reading' },
    h('header', { class: 'md-read-head' }, h('span', { class: 'md-rays', 'aria-hidden': 'true' }),
      h('span', { class: 'md-pill' }, icon('feather'), 'Méditation du jour'),
      h('div', { class: 'md-date' }, longDate(m.updated_at || Date.now())),
      h('h1', null, doc.title),
      m.reference ? h('div', { class: 'md-ref' }, icon('book'), m.reference) : null,
      h('div', { class: 'md-time' }, icon('clock'), `${readMinutes(richToText(m.body))} min de lecture`)),
    h('div', { class: 'md-body' }, renderRich(m.body)),
    attachmentsView(m.attachments, 'content', { large: true, download: m.allow_download !== false }),
    h('div', { class: 'reading-foot' }, exportButtons(doc, m.allow_download !== false)));
  const wrap = h('div', { class: 'stack lg' });
  const showRead = () => wrap.replaceChildren(
    h('div', { class: 'row between' }, backButton('#/accueil'), admin ? h('button', { class: 'btn sm', type: 'button', onclick: () => {
      wrap.replaceChildren(h('div', { class: 'row between' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: showRead }, icon('x'), 'Annuler')), meditationEditor(m, ctx));
      scrollToTop();
    } }, icon('edit'), 'Modifier') : null), view);
  showRead();
  return wrap;
}

function meditationEditor(m, ctx) {
  const title = h('input', { id: 'md-t', maxlength: 200, value: m?.title || '', placeholder: 'Titre de la méditation' });
  const ref = h('input', { id: 'md-r', maxlength: 120, value: m?.reference || '', placeholder: 'Texte de base, ex. Romains 8:28 (facultatif)' });
  const ed = richEditor(m?.body || '', { placeholder: 'Rédige la méditation… Sélectionne un passage pour le mettre en couleur ou le surligner.', onVerse: (ins) => pickVerse(ins) });
  const dl = h('input', { type: 'checkbox', id: 'md-dl', checked: m ? m.allow_download !== false : true });
  const picker = attachPicker({ big: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    const body = ed.value; if (!title.value.trim() || !richToText(body).trim()) { err.textContent = 'Donne un titre et écris la méditation.'; return; }
    if (!(await confirmBox('Publier cette méditation du jour ? Tous les membres la verront.', 'Publier'))) return;
    try {
      const att = picker.files().length ? [...(m?.attachments || []), ...(await uploadContent('daily', picker.files()))].slice(-3) : (m?.attachments || []);
      await api.saveDaily({ kind: 'meditation_day', title: title.value.trim(), reference: ref.value.trim(), body, attachments: att, allow_download: dl.checked, updated_at: new Date().toISOString(), updated_by: state.userId });
      toast('Méditation du jour publiée : tout le monde la voit'); ctx.rerender();
    } catch (e) { err.textContent = e.message; }
  }) }, icon('send'), 'Publier');
  return h('section', { class: 'card stack' }, h('h2', null, m ? 'Modifier la méditation du jour' : 'Écrire la méditation du jour'),
    h('p', { class: 'hint' }, 'Elle reste affichée les jours suivants tant que tu ne la remplaces pas.'),
    h('div', { class: 'field' }, h('label', { for: 'md-t' }, 'Titre'), title), h('div', { class: 'field' }, h('label', { for: 'md-r' }, 'Texte de base'), ref),
    ed.node, h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Audio, vidéo ou document (facultatif)'), picker.node),
    h('label', { class: 'check' }, dl, 'Les membres peuvent la télécharger (PDF, Word, fichiers)'), err, h('div', { class: 'row end' }, save));
}
