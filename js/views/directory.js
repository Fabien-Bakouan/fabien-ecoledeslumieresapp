import { toast, h, icon, empty, loading, fullName, norm, age, fmtDate, waUrl, debounce, errorBox } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { openModal } from '../util.js';
import { avatar, pageHead, roleBadge } from '../ui.js';
import { openMemberEditor } from './admin.js';

const baLabel = { oui: 'Oui', non: 'Pas encore' };

function row(label, value) { return value ? h('div', null, h('dt', null, label), h('dd', null, value)) : null; }

export function memberDetail(m, onChange) {
  const hidden = new Set(m.hidden || []);
  const contacts = (m.contacts || []).map((c) => {
    const wa = c.whatsapp ? waUrl(c.dial, c.number) : null;
    return h('div', { class: 'row' }, h('span', null, `${c.dial} ${c.number}`),
      wa ? h('a', { class: 'pill ok', href: wa, target: '_blank', rel: 'noopener noreferrer' }, icon('chat'), 'WhatsApp') : null);
  });
  let prof = null;
  if (m.profession_type === 'etudiant') prof = 'Étudiant(e)'; else if (m.profession_type === 'emploi') prof = m.profession;
  const a = age(m.birth_date);
  const body = h('div', { class: 'stack' },
    h('div', { class: 'profile-head' }, avatar(m, 'lg'),
      h('div', null, h('h2', null, fullName(m)), roleBadge(m))),
    h('dl', { class: 'kv' },
      row('Date de naissance', m.birth_date ? `${fmtDate(m.birth_date)}${a !== null ? ` (${a} ans)` : ''}` : null),
      row('Nationalité', m.nationality), row('Pays de résidence', m.residence_country),
      contacts.length ? h('div', null, h('dt', null, 'Contacts'), h('dd', null, h('div', { class: 'stack' }, contacts))) : null,
      row('Profession', prof), row('Études', m.etudes_none ? 'N\'étudie pas encore' : m.etudes),
      row('Né(e) de nouveau', baLabel[m.born_again]), row('Ministère', m.ministere), row('Service à l\'église', m.service_eglise),
      row('Service dans la société', m.service_societe), row('Un mot sur moi', m.about)),
    hidden.size && !can('members_edit') && m.id !== state.userId ? h('p', { class: 'hint' }, 'Certaines informations ne sont pas partagées par ce membre.') : null,
    m.id !== state.userId ? h('div', { class: 'row' },
      h('a', { class: 'btn primary', href: `#/reseau/${m.id}`, onclick: () => close() }, icon('chat'), 'Écrire'),
      h('button', { class: 'btn', type: 'button', onclick: async (ev) => {
        try { const r = await api.netInvite(m.id); toast(r === 'connected' ? `${fullName(m)} fait désormais partie de ton réseau` : 'Invitation envoyée'); ev.target.closest('button').disabled = true; } catch (e) { toast(e.message, true); } } }, icon('plus'), 'Ajouter à mon réseau')) : null,
    can('members_edit') ? h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: () => { close(); openMemberEditor(m.id, onChange); } }, icon('edit'), 'Modifier (administrateur)')) : null);
  const close = openModal(fullName(m), body, { wide: true });
}

export async function directoryView(ctx) {
  const all = await api.directory();
  await api.signedUrls(all.map((m) => m.photo_path));
  let q = '', sort = 'nom';
  const search = h('input', { type: 'search', id: 'dir-q', placeholder: 'Rechercher un nom…', 'aria-label': 'Rechercher un membre' });
  const sel = h('select', { id: 'dir-sort', 'aria-label': 'Trier par' },
    [['nom', 'Nom (A → Z)'], ['nom-desc', 'Nom (Z → A)'], ['prenoms', 'Prénom (A → Z)'], ['pays', 'Pays de résidence'], ['recent', 'Inscription récente']].map(([v, l]) => h('option', { value: v }, l)));
  const list = h('div', { class: 'people' });
  const count = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const cmp = (f) => (x, y) => String(f(x) || '').localeCompare(String(f(y) || ''), 'fr', { sensitivity: 'base' });
  const sorters = { nom: (x, y) => cmp((m) => m.nom)(x, y) || cmp((m) => m.prenoms)(x, y), 'nom-desc': (x, y) => -sorters.nom(x, y),
    prenoms: (x, y) => cmp((m) => m.prenoms)(x, y) || cmp((m) => m.nom)(x, y),
    pays: (x, y) => cmp((m) => m.residence_country || '\uffff')(x, y) || sorters.nom(x, y), recent: (x, y) => new Date(y.created_at) - new Date(x.created_at) };
  const draw = () => {
    const nq = norm(q);
    const shown = all.filter((m) => !nq || norm(`${m.prenoms} ${m.nom} ${m.nom} ${m.prenoms}`).includes(nq)).sort(sorters[sort]);
    list.replaceChildren(...shown.map((m) => {
      const sub = m.ministere || (m.profession_type === 'etudiant' ? 'Étudiant(e)' : m.profession) || m.residence_country || '';
      return h('button', { type: 'button', class: 'person', onclick: () => memberDetail(m, ctx.rerender) },
        avatar(m), h('div', { class: 'info' }, h('div', { class: 'nm' }, fullName(m)), (m.is_super || m.role === 'admin') ? h('div', { class: 'sub' }, m.is_super ? 'Fondateur' : 'Administrateur') : null, h('div', { class: 'sub' }, sub)));
    }));
    if (!shown.length) list.replaceChildren(empty('Aucun membre ne correspond.'));
    count.textContent = `${shown.length} membre${shown.length > 1 ? 's' : ''}`;
  };
  search.addEventListener('input', debounce(() => { q = search.value; draw(); }, 150));
  sel.addEventListener('change', () => { sort = sel.value; draw(); });
  draw();
  return h('div', { class: 'stack lg' }, pageHead('Mes frères et sœurs en Christ', 'Une seule famille, beaucoup de visages. Retrouve tes frères et sœurs.'),
    h('div', { class: 'toolbar' }, search, sel), count, list);
}
