import { h, icon, toast, busy, openModal } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { GUIDE } from '../guide-content.js';

function render(section) {
  return h('article', { class: 'guide-body' }, h('h2', null, section.title), section.blocks.map((b) => {
    if (b.t === 'p') return h('p', null, b.text);
    if (b.t === 'h3') return h('h3', null, b.text);
    if (b.t === 'ul') return h('ul', null, b.items.map((i) => h('li', null, i)));
    if (b.t === 'details') return h('details', null, h('summary', null, b.summary), b.items.map((i) => h('p', null, i)));
    return null;
  }));
}
const byId = (id) => GUIDE.find((s) => s.id === id);

/** Lecture seule de la politique et du règlement (écran d'inscription). */
export function openPolicy() {
  openModal('Politique de confidentialité et règlement', h('div', { class: 'stack lg' }, render(byId('confidentialite')), render(byId('reglement'))), { wide: true });
}

export async function guideView(ctx) {
  let cur = (ctx.param && byId(ctx.param)) ? ctx.param : GUIDE[0].id;
  const nav = h('nav', { class: 'guide-nav', 'aria-label': 'Sections du guide' });
  const body = h('div');
  const paint = () => {
    nav.replaceChildren(...GUIDE.map((s) => h('button', { type: 'button', 'aria-current': String(s.id === cur), onclick: () => { cur = s.id; paint(); window.scrollTo(0, 0); } }, s.title)));
    body.replaceChildren(render(byId(cur)));
  };
  paint();
  return h('div', { class: 'stack lg' }, pageHead('Découvrir la plateforme', 'Comment tout fonctionne, ce que tu peux faire, et comment tes données sont protégées.'), h('div', { class: 'guide' }, nav, body));
}

/** Écran affiché tant que le membre n'a pas accepté la politique de confidentialité. */
export function privacyGate(onDone) {
  const ok = h('input', { type: 'checkbox', id: 'pv-ok' });
  const go = h('button', { class: 'btn primary', type: 'button', onclick: () => {
    if (!ok.checked) { toast('Coche la case pour continuer.', true); return; }
    busy(go, async () => { try { await api.acceptPrivacy(); state.me.privacy_accepted_at = new Date().toISOString(); toast('Merci !'); onDone(); } catch (e) { toast(e.message, true); } });
  } }, 'Continuer');
  return h('div', { class: 'stack lg' }, pageHead('Bienvenue dans l\'École des Lumières', 'Avant de commencer, lis la politique de confidentialité et le règlement.'),
    render(byId('confidentialite')), render(byId('reglement')),
    h('div', { class: 'card stack' }, h('label', { class: 'check' }, ok, 'J\'ai lu la politique de confidentialité et le règlement, et je les accepte.'),
      h('div', { class: 'row end' }, h('a', { class: 'btn ghost', href: '#/guide' }, icon('info'), 'Voir tout le guide'), go)));
}
