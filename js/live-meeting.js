/* Alerte « Réunion en cours » : un bandeau en haut de l'écran pour toutes les personnes connectées
   qui ont accès à la réunion (la base ne renvoie que les réunions qu'on a le droit de voir). */
import { h, icon, safeUrl, nextWeekly } from './util.js';
import { state } from './state.js';
import * as api from './api.js';

const KEY = 'edl-live-hidden';
const hidden = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; } };
const hide = (id) => { try { sessionStorage.setItem(KEY, JSON.stringify([...hidden(), id])); } catch { /* */ } };
let timer = null, bar = null;

async function liveNow() {
  const now = Date.now();
  const list = await api.listMeetings().catch(() => []);
  const m = list.find((x) => { const s = new Date(x.starts_at).getTime(); return s <= now && s + (x.duration_minutes || 120) * 60000 > now; });
  if (m) return { id: 'm-' + m.id, title: m.title || 'Réunion', link: safeUrl(m.link) };
  const w = nextWeekly();
  if (w && w.live) {
    const same = list.find((x) => safeUrl(x.link) && Math.abs(new Date(x.starts_at) - w.start) < 4 * 3600e3);
    return { id: 'w-' + w.start.toISOString().slice(0, 10), title: 'La réunion du samedi', link: (same && safeUrl(same.link)) || safeUrl(state.settings?.weekly_meet_link) };
  }
  return null;
}

async function check() {
  if (!state.me || state.me.status !== 'approved') return;
  const live = await liveNow();
  if (!live || hidden().includes(live.id)) { if (bar) { bar.remove(); bar = null; } return; }
  if (bar && bar.dataset.id === live.id) return;
  if (bar) bar.remove();
  bar = h('div', { class: 'live-banner', role: 'status', dataset: { id: live.id } },
    h('span', { class: 'live-dot', 'aria-hidden': 'true' }),
    h('div', { class: 'grow' }, h('strong', null, 'Une réunion est en cours'), h('div', { class: 'small' }, live.title)),
    live.link ? h('a', { class: 'btn sm primary', href: live.link, target: '_blank', rel: 'noopener noreferrer' }, icon('video'), 'Rejoindre')
      : h('a', { class: 'btn sm primary', href: '#/reunions' }, 'Voir'),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Masquer l\'alerte', onclick: () => { hide(live.id); bar.remove(); bar = null; } }, icon('x')));
  document.body.append(bar);
}

export function startLiveMeetingWatch() {
  if (timer) return;
  check();
  timer = setInterval(() => { if (!document.hidden) check(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
export function stopLiveMeetingWatch() { clearInterval(timer); timer = null; if (bar) { bar.remove(); bar = null; } }
