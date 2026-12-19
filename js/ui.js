import { h, clear, initials, icon } from './util.js';
import { signedUrl, setMark } from './api.js';
import { state } from './state.js';
import { toast } from './util.js';

export function avatar(p, size = '') {
  const a = h('div', { class: `avatar ${size} ${toneFor((p.prenoms || '') + (p.nom || ''))}`, 'aria-hidden': 'true' }, initials(p));
  if (p.photo_path) signedUrl(p.photo_path).then((u) => { if (u) { clear(a); a.append(h('img', { src: u, alt: '', loading: 'lazy' })); } }).catch(() => {});
  return a;
}
/** Étiquette visible par tous : Fondateur ou Administrateur (rien pour un simple membre). */
export function roleBadge(p) {
  if (p.is_super) return h('span', { class: 'pill gold' }, icon('shield'), 'Fondateur');
  if (p.role === 'admin') return h('span', { class: 'pill gold' }, icon('shield'), 'Administrateur');
  return null;
}
/* Épingle personnelle (visible de soi seul) sur une annonce, un document ou une réunion. */
export const isPinned = (kind, id) => !!(state.marks[`${kind}:${id}`] || {}).pinned;
export function pinButton(kind, id, onChange) {
  const on = isPinned(kind, id);
  return h('button', { class: 'icon-btn sm' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': on ? 'Retirer mon épingle' : 'Épingler pour moi', title: on ? 'Retirer mon épingle' : 'Épingler pour moi',
    onclick: async () => { try { await setMark(kind, id, !on, null); if (!on) state.marks[`${kind}:${id}`] = { pinned: true }; else delete state.marks[`${kind}:${id}`]; onChange && onChange(); } catch (e) { toast(e.message, true); } } }, icon('pin'));
}
export function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? pageDesc(title, sub) : null), actions.length ? h('div', { class: 'row' }, actions) : null);
}

/* Texte de présentation d'une page : le Fondateur ou un administrateur ayant le droit « texts » peut le réécrire.
   Le texte modifié est gardé dans les réglages (clé desc:<titre>) ; vide = texte d'origine. */
const canEditTexts = () => !!state.me && state.me.role === 'admin' && (!!state.me.is_super || !!(state.me.permissions || {}).texts || !!(state.me.permissions || {}).settings);
export function pageDesc(title, sub, cls) {
  const key = 'desc:' + slugKey(title);
  const custom = () => { const v = (state.settings || {})[key]; return typeof v === 'string' && v.trim() ? v : null; };
  const txt = h('span', { class: 'pd-txt' });
  const p = h('p', { class: 'page-desc' + (cls ? ' ' + cls : '') }, txt);
  const paint = () => { const c = custom(); txt.textContent = c || sub; txt.toggleAttribute('data-no-i18n', !!c); };
  paint();
  if (canEditTexts()) p.append(h('button', { class: 'pd-edit', type: 'button', 'aria-label': 'Modifier le texte de présentation', title: 'Modifier le texte', onclick: () => editDesc(key, sub, custom, paint) }, icon('edit')));
  return p;
}
const slugKey = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
async function editDesc(key, sub, custom, paint) {
  const { openModal, confirmBox } = await import('./util.js');
  const { saveSetting } = await import('./api.js');
  const ta = h('textarea', { rows: 6, maxlength: 1200, id: 'pd-ta' }); ta.value = custom() || sub;
  const err = h('p', { class: 'err', role: 'alert' });
  const save = async (value) => {
    if (!(await confirmBox(value ? 'Publier ce nouveau texte de présentation ? Tous les membres le verront.' : 'Remettre le texte d\'origine ?', value ? 'Publier' : 'Remettre'))) return;
    try { await saveSetting(key, value); state.settings = { ...(state.settings || {}), [key]: value }; paint(); close(); toast('Texte enregistré'); } catch (e) { err.textContent = e.message; }
  };
  const form = h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); const v = ta.value.trim(); if (!v) { err.textContent = 'Écris le texte, ou remets le texte d\'origine.'; return; } save(v === sub ? '' : v); } },
    h('div', { class: 'field' }, h('label', { for: 'pd-ta' }, 'Texte affiché sous le titre de la page'), ta),
    err, h('div', { class: 'row between' }, custom() ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => save('') }, icon('refresh'), 'Remettre le texte d\'origine') : h('span'), h('button', { class: 'btn primary', type: 'submit' }, icon('check'), 'Enregistrer')));
  const close = openModal('Modifier le texte de présentation', form);
}

import { CONTACT_WHATSAPP, CONTACT_EMAIL } from './config.js';
/** Pour les personnes qui veulent intégrer l'École pour la première fois. */
export function joinContactCard() {
  const wa = (n) => h('a', { href: 'https://wa.me/' + n.replace(/\D/g, ''), target: '_blank', rel: 'noopener noreferrer' }, n);
  return h('div', { class: 'card stack small' },
    h('strong', null, 'Tu veux intégrer l\'École pour la première fois ?'),
    h('p', { class: 'muted' }, 'L\'inscription est gratuite. Après avoir créé ton compte, tu peux nous contacter pour signaler ton inscription :'),
    h('div', { class: 'stack' },
      h('div', null, 'WhatsApp : ', ...CONTACT_WHATSAPP.flatMap((n, i) => (i ? [' · ', wa(n)] : [wa(n)]))),
      h('div', null, 'E-mail : ', h('a', { href: 'mailto:' + CONTACT_EMAIL }, CONTACT_EMAIL))));
}

/** Revenir à la page précédente (Favoris, Réseau…), sinon à la page indiquée. */
export function goBack(fallback) {
  if (state.navStack.length) history.back(); else location.hash = fallback;
}
export function backButton(fallback, label = 'Retour') {
  return h('button', { type: 'button', class: 'icon-btn back', 'aria-label': label, title: label, onclick: () => goBack(fallback) }, icon('back'));
}

/** Écran de discussion plein écran (comme WhatsApp) : en-tête fixe + fil + zone d'écriture. */
export function chatScreen({ back, lead, title, sub, actions = [], notice = null, chat, tone = '' }) {
  const subEl = h('div', { class: 'cs-sub' }, sub || '');
  const noticeEl = h('div', { class: 'cs-notice', hidden: !notice }, notice || '');
  const node = h('section', { class: 'chat-screen ' + tone },
    h('header', { class: 'cs-head' }, backButton(back), lead, h('div', { class: 'cs-title grow' }, h('div', { class: 'cs-name ell' }, title), subEl), h('div', { class: 'cs-actions' }, actions)),
    noticeEl, chat);
  return { node, setSub: (t) => { subEl.textContent = t || ''; }, setNotice: (t) => { noticeEl.textContent = t || ''; noticeEl.hidden = !t; } };
}

/** Pastille ronde colorée avec initiales (pour les groupes). */
const TONES = ['t-blue', 't-green', 't-coral', 't-violet', 't-gold', 't-teal', 't-rose'];
export function toneFor(str) { let x = 0; for (const c of String(str || '')) x = (x * 31 + c.charCodeAt(0)) >>> 0; return TONES[x % TONES.length]; }
export function groupAvatar(name, size = '') {
  const ini = String(name || '?').split(/\s+/).filter((w) => w.length > 2 || /^[A-ZÉ]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  return h('div', { class: `avatar ${size} ${toneFor(name)}`, 'aria-hidden': 'true' }, ini);
}
