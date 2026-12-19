import { h, icon, toast, confirmBox, empty, busy, fmtShort } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';

export async function prayerView(ctx) {
  const isInter = state.myCommissions.some((m) => m.commission_id === 'intercesseurs' && m.status === 'approved');
  const sees = isInter || can('prayers');
  const list = await api.listPrayers();
  let filter = 'open';

  const txt = h('textarea', { id: 'pr-text', maxlength: 2000, rows: 4, placeholder: 'Écris ton sujet de prière…', required: true });
  const anon = h('input', { type: 'checkbox', id: 'pr-anon' });
  const err = h('p', { class: 'err', role: 'alert' });
  const send = h('button', { class: 'btn primary', type: 'submit' }, icon('heart'), 'Déposer ce sujet');
  const form = h('form', { class: 'card form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'pr-text' }, 'Un sujet de prière à partager'), txt,
      h('span', { class: 'hint' }, 'Il sera reçu par les intercesseurs de l\'École.')),
    h('label', { class: 'check' }, anon, 'Rester anonyme (les intercesseurs ne verront pas mon nom)'),
    err, h('div', { class: 'row end' }, send));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    if (!txt.value.trim()) { err.textContent = 'Écris ton sujet avant de l\'envoyer.'; return; }
    if (!(await confirmBox(anon.checked ? 'Déposer ce sujet de prière de façon anonyme ?' : 'Déposer ce sujet de prière ?', 'Déposer'))) return;
    try { await busy(send, () => api.addPrayer(state.userId, txt.value.trim(), anon.checked)); toast('Sujet déposé. Merci !'); ctx.rerender(); }
    catch (e) { err.textContent = e.message; }
  });

  const out = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    out.replaceChildren();
    const shown = sees ? list.filter((r) => r.status === filter) : list;
    if (!shown.length) out.append(empty(sees ? (filter === 'open' ? 'Aucun sujet en attente.' : 'Aucun sujet marqué comme exaucé.') : 'Tu n\'as pas encore déposé de sujet.'));
    shown.forEach((r) => out.append(h('article', { class: 'card prayer stack' },
      h('div', { class: 'row between' },
        h('div', { class: 'pills' },
          h('span', { class: 'pill' }, r.anonymous ? (r.mine ? 'Anonyme (toi)' : 'Anonyme') : (r.author || '—')),
          r.status === 'answered' ? h('span', { class: 'pill ok' }, icon('check'), 'Exaucé') : null,
          h('time', { datetime: r.created_at }, fmtShort(r.created_at)))),
      h('p', { class: 'body' }, r.content),
      h('div', { class: 'row' },
        (r.mine || sees) ? h('button', { class: 'btn sm', type: 'button', onclick: async () => {
          try { await api.setPrayerStatus(r.id, r.status === 'open' ? 'answered' : 'open'); ctx.rerender(); } catch (e) { toast(e.message, true); } } },
          r.status === 'open' ? 'Marquer comme exaucé' : 'Rouvrir') : null,
        (r.mine || can('prayers')) ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
          if (await confirmBox('Supprimer ce sujet de prière ?', 'Supprimer')) { try { await api.deletePrayer(r.id); ctx.rerender(); } catch (e) { toast(e.message, true); } } } }, icon('trash'), 'Supprimer') : null))));
  };
  if (sees) {
    [['open', 'En attente'], ['answered', 'Exaucés']].forEach(([k, label]) => {
      const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === filter), onclick: () => { filter = k; tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); draw(); } }, label);
      tabs.append(b);
    });
  }
  draw();
  return h('div', { class: 'stack lg' },
    pageHead('Sujets de prière', sees ? 'Tu reçois les sujets déposés par les membres.' : 'Dépose tes requêtes, les intercesseurs les porteront.'),
    form,
    h('section', { class: 'stack' }, h('h2', null, sees ? 'Sujets reçus' : 'Mes sujets'), sees ? tabs : null, out));
}
