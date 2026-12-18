import { h, clear, initials, icon } from './util.js';
import { signedUrl, setMark } from './api.js';
import { state } from './state.js';
import { toast } from './util.js';

export function avatar(p, size = '') {
  const a = h('div', { class: 'avatar ' + size, 'aria-hidden': 'true' }, initials(p));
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
  return h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('p', null, sub) : null), actions.length ? h('div', { class: 'row' }, actions) : null);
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
