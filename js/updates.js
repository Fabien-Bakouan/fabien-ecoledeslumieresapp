/* Mises à jour : l'appli installée sur l'écran d'accueil (surtout iPhone) ne se recharge presque jamais seule.
   1) On compare régulièrement version.json avec celui du démarrage : si le site a changé, un bandeau propose « Mettre à jour ».
   2) « Tirer pour actualiser » : en haut de la page, tirer vers le bas recharge la dernière version. */
import { h, icon, hardRefresh, openModal, scrollBox } from './util.js';

let startVersion = null, banner = null;
const readVersion = () => fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.v) || null).catch(() => null);

async function check() {
  if (document.hidden || banner) return;
  const v = await readVersion();
  if (!v) return;
  if (!startVersion) { startVersion = v; return; }
  if (v !== startVersion) showBanner();
}

/* Nouveautés : changelog.json = [{ v, date, title, items: [[icône, texte], …] }], le plus récent en premier.
   Chaque entrée porte le même « v » que version.json au moment de la mise en ligne. */
const SEEN = 'edl-seen-v';
// Lu au chargement, avant que l'appli n'écrive ses propres réglages : ce membre était-il déjà venu ?
const CAME_BEFORE = (() => { try { return Object.keys(localStorage).some((k) => k.startsWith('edl-') || k.startsWith('sb-')); } catch { return false; } })();
const readChangelog = () => fetch('changelog.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
const between = (log, after, upTo) => (Array.isArray(log) ? log : []).filter((e) => e && e.v && (!after || e.v > after) && (!upTo || e.v <= upTo));

function newsList(entries) {
  return h('div', { class: 'news-list' }, entries.map((e) => h('section', { class: 'news-entry' },
    entries.length > 1 || e.title ? h('div', { class: 'news-head' }, h('strong', null, e.title || 'Nouveautés'), e.date ? h('span', { class: 'muted small' }, new Date(e.date + 'T12:00:00').toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long' })) : null) : null,
    h('ul', { class: 'news-items' }, (e.items || []).map(([ic, txt]) => h('li', null, h('span', { class: 'news-ico' }, icon(ic || 'sun')), h('span', null, txt)))))));
}

/** Ouvre la fenêtre des nouveautés. Avec onUpdate, propose le bouton « Mettre à jour ». */
export function showNews(entries, onUpdate) {
  if (!entries.length) return;
  const btn = onUpdate ? h('button', { class: 'btn primary', type: 'button', onclick: () => onUpdate(btn) }, icon('refresh'), 'Mettre à jour maintenant') : null;
  const close = openModal(onUpdate ? 'Nouvelle version disponible' : 'Quoi de neuf ?', h('div', { class: 'stack news' },
    h('div', { class: 'news-hero' }, h('span', { class: 'news-spark' }, '✨'), h('p', null, onUpdate ? 'Voici ce que la nouvelle version apporte :' : 'Le site vient d\'être mis à jour. Voici les nouveautés :')),
    newsList(entries),
    h('div', { class: 'row end' }, btn || h('button', { class: 'btn primary', type: 'button', onclick: () => close() }, icon('check'), 'Super, merci !'))));
}

/** Après une mise à jour : montre une seule fois ce qui a changé depuis la dernière visite. */
export async function whatsNew() {
  const cur = await readVersion();
  if (!cur) return;
  let seen = null; try { seen = localStorage.getItem(SEEN); } catch {}
  // Membre déjà venu avant que ce suivi existe : on lui montre aussi les nouveautés.
  if (!seen && CAME_BEFORE) seen = '0';
  try { localStorage.setItem(SEEN, cur); } catch {}
  if (!seen || seen >= cur) return; // toute première visite : rien à montrer
  const entries = between(await readChangelog(), seen, cur);
  if (entries.length && !document.querySelector('.modal-overlay')) showNews(entries);
}

function showBanner() {
  const btn = h('button', { class: 'btn primary sm', type: 'button', onclick: () => hardRefresh(btn) }, icon('refresh'), 'Mettre à jour');
  const from = startVersion;
  const more = h('button', { class: 'news-link', type: 'button', hidden: true, onclick: async () => showNews(between(await readChangelog(), from), hardRefresh) }, 'Voir les nouveautés');
  readChangelog().then((log) => { if (between(log, from).length) more.hidden = false; });
  banner = h('div', { class: 'update-banner', role: 'status' }, h('span', { class: 'grow' }, 'Une nouvelle version du site est disponible.', ' ', more), btn,
    h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Plus tard', onclick: () => { banner.remove(); banner = null; startVersion = null; setTimeout(check, 30 * 60000); } }, icon('x')));
  document.body.append(banner);
}

function pullToRefresh() {
  let y0 = null, dist = 0;
  const tip = h('div', { class: 'ptr', 'aria-hidden': 'true' }, icon('refresh'));
  document.body.append(tip);
  const blocked = (t) => document.body.classList.contains('chat-mode') || document.body.classList.contains('nav-open') || document.querySelector('.modal, dialog[open]')
    || (t.closest && t.closest('input, textarea, select, [contenteditable], .chat-list, .emoji-grid, .modal'));
  window.addEventListener('touchstart', (e) => { y0 = (scrollBox().scrollTop <= 0 && e.touches.length === 1 && !blocked(e.target)) ? e.touches[0].clientY : null; dist = 0; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dist = Math.max(0, e.touches[0].clientY - y0);
    if (scrollBox().scrollTop > 0) { y0 = null; dist = 0; }
    const p = Math.min(dist / 90, 1);
    tip.style.setProperty('--p', p.toFixed(2));
    tip.classList.toggle('show', dist > 12);
    tip.classList.toggle('ready', dist >= 90);
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (y0 !== null && dist >= 90) { tip.classList.add('spinning'); hardRefresh(); }
    else tip.classList.remove('show', 'ready');
    y0 = null; dist = 0;
  });
}

export function startUpdates() {
  check();
  setInterval(check, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  pullToRefresh();
}
