/* Thème : Auto (suit le téléphone), Clair ou Nuit. Le choix est gardé sur l'appareil. */
import { h, icon } from './util.js';

const KEY = 'edl-theme';
export const getTheme = () => { try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; } };
const isDark = (t) => t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);

export function applyTheme(t = getTheme()) {
  const root = document.documentElement;
  if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark(t) ? '#0d1220' : '#faf6ef');
  document.querySelectorAll('.theme-switch button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
}
export function setTheme(t) { try { localStorage.setItem(KEY, t); } catch { /* */ } document.documentElement.classList.add('theme-anim'); applyTheme(t); setTimeout(() => document.documentElement.classList.remove('theme-anim'), 500); }
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
applyTheme();

/** Sélecteur Clair / Nuit / Auto. */
export const themeSwitch = () => h('div', { class: 'theme-switch', role: 'group', 'aria-label': 'Thème' },
  [['light', 'sun', 'Clair'], ['dark', 'moon', 'Nuit'], ['auto', 'auto', 'Auto']].map(([t, ic, l]) =>
    h('button', { type: 'button', dataset: { t }, 'aria-pressed': String(getTheme() === t), title: l, onclick: () => setTheme(t) }, icon(ic), h('span', null, l))));

/** Bouton rond qui passe du clair à la nuit. */
export const themeToggle = () => h('button', { class: 'icon-btn top-theme', type: 'button', 'aria-label': 'Mode nuit', title: 'Mode nuit / clair',
  onclick: () => setTheme(isDark(getTheme()) ? 'light' : 'dark') }, h('span', { class: 'ti-sun' }, icon('sun')), h('span', { class: 'ti-moon' }, icon('moon')));
