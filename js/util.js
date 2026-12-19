import { LOCALE, LANG } from './i18n.js';
import { TIMEZONE, TIMEZONE_LABEL, WEEKLY } from './config.js';

/* ---------- DOM sûr : tout texte passe par createTextNode ---------- */
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  let pendingValue;
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) { if (typeof v === 'function') e.addEventListener(k.slice(2), v); }
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k === 'value') pendingValue = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden' || k === 'required') e[k] = true;
    else if (k === 'style') continue; // jamais de style en ligne
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  add(e, kids);
  if (pendingValue !== undefined) e.value = pendingValue;
  return e;
}
export function add(e, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}
export function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }

const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  crop: 'M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14', rotate: 'M4 4v6h6M4.6 15a8 8 0 101.9-8.3L4 10', volume: 'M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13', mute: 'M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6',
  home: 'M3 11l9-8 9 8M5 10v10h14V10', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  megaphone: 'M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1zM15 9a4 4 0 010 6M18 6a8 8 0 010 12',
  heart: 'M12 21s-8-5.3-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 5.7-8 11-8 11z',
  users: 'M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8',
  user: 'M20 21v-1a5 5 0 00-5-5H9a5 5 0 00-5 5v1M12 11a4 4 0 100-8 4 4 0 000 8z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', logout: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9',
  menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeoff: 'M3 3l18 18M10.6 6.1A9.6 9.6 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 6.7C3.8 8.5 2 12 2 12s4 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 004.2 4.2',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4', moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z', auto: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 3v18', reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z', check: 'M5 12l5 5 9-10', check2: 'M1.5 12.5l5 5 9.5-10.5M10.5 16.5l1 1 9.5-10.5', mail: 'M3 6h18v12H3zM3 7l9 6 9-6', x: 'M6 6l12 12M18 6L6 18', clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  chat: 'M21 12a9 9 0 01-13.3 7.9L3 21l1.2-4.5A9 9 0 1121 12z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  video: 'M3 7h12v10H3zM15 11l6-3v8l-6-3', pin: 'M12 17v5M9 3h6l-1 6 3 3H7l3-3z', camera: 'M4 8h4l2-3h4l2 3h4v12H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-5-5',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14', refresh: 'M20 11a8 8 0 00-14.6-4.5M4 4v4h4M4 13a8 8 0 0014.6 4.5M20 20v-4h-4', share: 'M12 3v12M8 7l4-4 4 4M7 10H5v11h14V10h-2', send: 'M3 11l18-8-8 18-2-8z', file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  book: 'M5 4h13v16H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h11', gift: 'M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-3 0-4-4-1-4 2 0 1 4 1 4zM12 8c3 0 4-4 1-4-2 0-1 4-1 4z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8v.01', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  lifebuoy: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 15a3 3 0 100-6 3 3 0 000 6zM5.6 5.6l3.5 3.5M14.9 14.9l3.5 3.5M18.4 5.6l-3.5 3.5M9.1 14.9l-3.5 3.5',
  headphones: 'M3 18v-6a9 9 0 0118 0v6M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z', copy: 'M9 9h11v11H9zM5 15V4h11', mic: 'M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3zM6 11a6 6 0 0012 0M12 17v4M9 21h6',
  smile: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8.5 14a4.5 4.5 0 007 0M9 9.5v.01M15 9.5v.01', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  dots: 'M12 5v.01M12 12v.01M12 19v.01', stop: 'M7 7h10v10H7z', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2l.4 2.7h4l.4-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  back: 'M15 5l-7 7 7 7', chevron: 'M9 5l7 7-7 7', play: 'M8 5v14l11-7z', pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5v.01', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  whatsapp: 'M20 12a8 8 0 01-11.8 7L4 20l1.1-4A8 8 0 1120 12zM9 8.5c0 3 2.5 6.5 6.5 6.5l1-1.5-2-1-1 1c-1-.5-2.5-2-3-3l1-1-1-2z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', feather: 'M20 4C12 4 6 10 6 18M6 18l-2 2M6 18h7l7-7V4', hand: 'M12 21c-4 0-7-3-7-7v-3a1.5 1.5 0 013 0V6a1.5 1.5 0 013 0v4-6a1.5 1.5 0 013 0v6-4a1.5 1.5 0 013 0v8c0 4-3 7-8 7z',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', paperclip: 'M20 11l-8.5 8.5a5 5 0 01-7-7L13 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L14 7', bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4', table: 'M3 5h18v14H3zM3 10h18M9 5v14',
};
export function icon(name) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name] || ''); s.append(p);
  return s;
}

/* ---------- liens ---------- */
export function safeUrl(u, prefix = 'https://') {
  try {
    const url = new URL(String(u || '').trim());
    if (url.protocol !== 'https:') return null;
    if (prefix !== 'https://' && !url.href.startsWith(prefix)) return null;
    return url.href;
  } catch { return null; }
}
export function waUrl(dial, number) {
  const d = String(dial || '').replace(/\D/g, ''), n = String(number || '').replace(/\D/g, '');
  return d && n ? `https://wa.me/${d}${n}` : null;
}

/* ---------- toasts & modales ---------- */
let toastBox;
export function toast(msg, bad = false) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg);
  toastBox.append(t); setTimeout(() => t.remove(), bad ? 6000 : 3200);
}
export function openModal(title, content, { wide = false, full = false } = {}) {
  const prev = document.activeElement;
  const overlay = h('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev && prev.focus && prev.focus(); };
  const onKey = (ev) => { if (ev.key === 'Escape' && overlay === [...document.querySelectorAll('.modal-overlay')].pop()) { ev.stopImmediatePropagation(); close(); } };
  const box = h('div', { class: 'modal' + (wide ? ' wide' : '') + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', null, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Fermer', onclick: close }, icon('x'))),
    h('div', { class: 'modal-body' }, content));
  overlay.append(box);
  overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  const f = box.querySelector('input,select,textarea,button.btn'); f && f.focus();
  return close;
}
let confirmOpen = false;
export function confirmBox(message, okLabel = 'Confirmer') {
  // double appui rapide : une seule confirmation à la fois (évite les doubles publications)
  if (confirmOpen) return Promise.resolve(false);
  confirmOpen = true;
  return new Promise((res) => {
    const resolve = (v) => { confirmOpen = false; res(v); };
    let done = false;
    const finish = (v) => { if (!done) { done = true; close(); resolve(v); } };
    const body = h('div', { class: 'stack' }, h('p', null, message),
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => finish(false) }, 'Annuler'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => finish(true) }, okLabel)));
    const close = openModal('Confirmation', body);
    // fermeture par ✕ / Échap = annulation
    const mo = new MutationObserver(() => { if (!document.body.contains(body)) { mo.disconnect(); if (!done) { done = true; resolve(false); } } });
    mo.observe(document.body, { childList: true, subtree: true });
  });
}
export const loading = () => h('div', { class: 'loading', role: 'status' }, h('div', { class: 'spin' }), h('span', { class: 'sr' }, 'Chargement…'));
export const empty = (msg) => h('div', { class: 'empty' }, msg);
export const errorBox = (e) => h('div', { class: 'card' }, h('p', { class: 'err' }, 'Une erreur est survenue : ' + (e && e.message ? e.message : e)));
export async function busy(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

/* ---------- texte ---------- */
export const initials = (p) => ((p.prenoms || '').trim()[0] || '') + ((p.nom || '').trim()[0] || '') || '?';
export const fullName = (p) => `${p.prenoms || ''} ${(p.nom || '').toUpperCase()}`.trim();
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function age(iso) {
  if (!iso) return null;
  const b = new Date(iso + 'T00:00:00'), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a >= 0 && a < 130 ? a : null;
}
export const fmtDate = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const fmtShort = (d) => new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
export function fmtDuration(min) {
  if (!min) return 'Non précisée';
  if (min < 60) return `${min} min`;
  const hh = Math.floor(min / 60), mm = min % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
}

/* ---------- fuseau horaire de référence ---------- */
const dtf = (tz, opts) => new Intl.DateTimeFormat(LOCALE, { timeZone: tz, ...opts });
function parts(ms, tz) {
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))) o[p.type] = p.value;
  return o;
}
function offsetMs(ms, tz) {
  const p = parts(ms, tz);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
/** "2026-12-19T21:00" lu dans le fuseau de référence -> Date (instant réel) */
export function zonedToDate(local, tz = TIMEZONE) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = guess - offsetMs(guess, tz);
  t = guess - offsetMs(t, tz);
  return new Date(t);
}
/** Date -> "YYYY-MM-DDTHH:mm" dans le fuseau de référence (pour <input datetime-local>) */
export function dateToZonedLocal(d, tz = TIMEZONE) {
  const p = parts(d.getTime(), tz);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function dayParts(d, tz = TIMEZONE) {
  return { day: dtf(tz, { day: 'numeric' }).format(d), mon: dtf(tz, { month: 'short' }).format(d).replace('.', '') };
}
export function fmtWhen(d, tz = TIMEZONE) {
  const s = dtf(tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const t = dtf(tz, { hour: '2-digit', minute: '2-digit' }).format(d).replace(':', LANG === 'en' ? ':' : ' h ');
  return { date: s.charAt(0).toUpperCase() + s.slice(1), time: t };
}
/** Si l'appareil est dans un autre fuseau, renvoie l'heure locale de l'appareil, sinon null */
export function localHint(d) {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!local || offsetMs(d.getTime(), local) === offsetMs(d.getTime(), TIMEZONE)) return null;
  const sameDay = dtf(local, { dateStyle: 'short' }).format(d) === dtf(TIMEZONE, { dateStyle: 'short' }).format(d);
  const t = dtf(local, { hour: '2-digit', minute: '2-digit' }).format(d).replace(':', LANG === 'en' ? ':' : ' h ');
  return sameDay ? t : dtf(local, { weekday: 'short' }).format(d) + ' ' + t;
}
export const tzLabel = () => TIMEZONE_LABEL;

/** Prochaine (ou actuelle) réunion hebdomadaire : { start, end, live } */
export function nextWeekly(now = new Date()) {
  const p = parts(now.getTime(), TIMEZONE);
  for (let i = 0; i < 9; i++) {
    const day = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + i));
    if (day.getUTCDay() !== WEEKLY.weekday) continue;
    const ymd = day.toISOString().slice(0, 10);
    const start = zonedToDate(`${ymd}T${WEEKLY.start}`), end = zonedToDate(`${ymd}T${WEEKLY.end}`);
    if (end > now) return { start, end, live: start <= now };
  }
  return null;
}
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- divers ---------- */
export const fmtBytes = (n) => !n ? '' : n < 1024 ? `${n} o` : n < 1048576 ? `${Math.round(n / 1024)} Ko` : `${(n / 1048576).toFixed(1)} Mo`;
export function fmtDateTime(d) {
  const x = new Date(d), today = new Date();
  const sameDay = x.toDateString() === today.toDateString();
  const t = x.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }).replace(':', LANG === 'en' ? ':' : ' h ');
  return sameDay ? `Aujourd'hui, ${t}` : `${x.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}, ${t}`;
}
/** Texte -> noeuds ; seuls les liens https:// deviennent cliquables. */
export function linkify(text) {
  const out = []; const re = /https:\/\/[^\s<>"']+/g; let last = 0, m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const url = safeUrl(m[0].replace(/[).,;!?]+$/, ''));
    const shown = m[0].replace(/[).,;!?]+$/, '');
    out.push(url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, shown) : shown);
    last = m.index + shown.length; re.lastIndex = last;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
export const slug = (name) => String(name || 'fichier').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);

/** Actualiser : recharge les fichiers du site depuis le serveur (pour voir une mise à jour), puis la page. */
export async function hardRefresh(btn) {
  if (btn) btn.classList.add('spinning');
  try {
    const own = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin) && /\.(js|css|json|webmanifest)(\?|$)/.test(u) && !/\/data\/bible\//.test(u));
    const urls = [...new Set([location.origin + location.pathname, ...own])];
    await Promise.race([Promise.all(urls.map((u) => fetch(u, { cache: 'reload' }).catch(() => null))), new Promise((r) => setTimeout(r, 6000))]);
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.update().catch(() => {});
  } catch { /* on recharge quand même */ }
  location.reload();
}

/* Zone qui défile : sur téléphone c'est la colonne principale (les barres du haut et du bas restent fixes),
   sur ordinateur c'est la page. */
export function scrollBox() {
  const m = document.querySelector('.main-col');
  return m && getComputedStyle(m).overflowY === 'auto' ? m : (document.scrollingElement || document.documentElement);
}
export function scrollToTop(opts) { scrollBox().scrollTo({ top: 0, ...(opts || {}) }); }
