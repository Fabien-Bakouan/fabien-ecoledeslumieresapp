/* Mises à jour : l'appli installée sur l'écran d'accueil (surtout iPhone) ne se recharge presque jamais seule.
   1) On compare régulièrement version.json avec celui du démarrage : si le site a changé, un bandeau propose « Mettre à jour ».
   2) « Tirer pour actualiser » : en haut de la page, tirer vers le bas recharge la dernière version. */
import { h, icon, hardRefresh } from './util.js';

let startVersion = null, banner = null;
const readVersion = () => fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.v) || null).catch(() => null);

async function check() {
  if (document.hidden || banner) return;
  const v = await readVersion();
  if (!v) return;
  if (!startVersion) { startVersion = v; return; }
  if (v !== startVersion) showBanner();
}

function showBanner() {
  const btn = h('button', { class: 'btn primary sm', type: 'button', onclick: () => hardRefresh(btn) }, icon('refresh'), 'Mettre à jour');
  banner = h('div', { class: 'update-banner', role: 'status' }, h('span', { class: 'grow' }, 'Une nouvelle version du site est disponible.'), btn,
    h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Plus tard', onclick: () => { banner.remove(); banner = null; startVersion = null; setTimeout(check, 30 * 60000); } }, icon('x')));
  document.body.append(banner);
}

function pullToRefresh() {
  let y0 = null, dist = 0;
  const tip = h('div', { class: 'ptr', 'aria-hidden': 'true' }, icon('refresh'));
  document.body.append(tip);
  const blocked = (t) => document.body.classList.contains('chat-mode') || document.body.classList.contains('nav-open') || document.querySelector('.modal, dialog[open]')
    || (t.closest && t.closest('input, textarea, select, [contenteditable], .chat-list, .emoji-grid, .modal'));
  window.addEventListener('touchstart', (e) => { y0 = (window.scrollY <= 0 && e.touches.length === 1 && !blocked(e.target)) ? e.touches[0].clientY : null; dist = 0; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dist = Math.max(0, e.touches[0].clientY - y0);
    if (window.scrollY > 0) { y0 = null; dist = 0; }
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
