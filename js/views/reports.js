import { h, icon, toast, empty, fmtDateTime, fullName } from '../util.js';
import * as api from '../api.js';
import { attachmentsView } from '../attach.js';

/** Administration › Signalements : contenus signalés par les membres ou repérés automatiquement. */
export async function reportsPanel(ctx) {
  const [reps, dir] = await Promise.all([api.listReports(), api.directory()]);
  const who = (id) => { const p = dir.find((x) => x.id === id); return p ? fullName(p) : 'Membre inconnu'; };
  let filter = 'open';
  const list = h('div', { class: 'stack' });
  const chips = h('div', { class: 'chips' });
  const paint = () => {
    chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === filter)));
    const f = reps.filter((r) => r.status === filter);
    list.replaceChildren(...(f.length ? f.map((r) => h('article', { class: 'report' + (r.status === 'done' ? ' done' : '') },
      h('div', { class: 'row between' }, h('div', null, h('strong', null, r.place || 'Contenu'), h('div', { class: 'muted small' }, `${fmtDateTime(r.created_at)} · ${r.reporter_id ? 'signalé par ' + who(r.reporter_id) : 'repéré automatiquement'}`)),
        h('span', { class: 'pill ' + (r.status === 'open' ? 'warn' : 'ok') }, r.status === 'open' ? 'À examiner' : 'Traité')),
      h('div', { class: 'report-body' }, h('div', { class: 'muted small' }, `Écrit par ${who(r.author_id)}`), r.excerpt ? h('p', null, r.excerpt) : null, attachmentsView(r.attachments, 'chat')),
      r.reason ? h('p', { class: 'small' }, h('strong', null, 'Motif : '), r.reason) : null,
      h('div', { class: 'row end' },
        r.author_id ? h('a', { class: 'btn sm ghost', href: `#/reseau/${r.author_id}` }, icon('chat'), 'Écrire à l\'auteur') : null,
        h('button', { class: 'btn sm ' + (r.status === 'open' ? 'primary' : ''), type: 'button', onclick: async () => {
          try { await api.setReportStatus(r.id, r.status === 'open' ? 'done' : 'open'); r.status = r.status === 'open' ? 'done' : 'open'; paint(); ctx.refreshCounters && ctx.refreshCounters(); } catch (e) { toast(e.message, true); }
        } }, icon('check'), r.status === 'open' ? 'Marquer comme traité' : 'Rouvrir')))) : [empty(filter === 'open' ? 'Aucun signalement à examiner. Gloire à Dieu !' : 'Aucun signalement traité.')]));
  };
  [['open', 'À examiner'], ['done', 'Traités']].forEach(([k, l]) => chips.append(h('button', { type: 'button', class: 'chip', dataset: { k }, onclick: () => { filter = k; paint(); } }, l)));
  paint();
  return h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Les discussions privées ne sont jamais lues automatiquement : tu vois seulement les messages qu\'un membre a choisi de signaler, et ceux des commissions repérés par des mots inappropriés.'), chips, list);
}
