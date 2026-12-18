import { h, icon, toast, busy, openModal, linkify, slug, fmtDateTime } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';

export async function donateView(ctx) {
  const d = (await api.getDonation()) || { message: '', methods: [], poster_path: null };
  const methods = Array.isArray(d.methods) ? d.methods : [];
  const poster = h('div');
  if (d.poster_path) api.fileUrl('site', d.poster_path).then((u) => poster.replaceChildren(h('img', { class: 'poster', src: u, alt: 'Affiche des modalités pour soutenir l\'œuvre' }))).catch(() => {});
  const copy = async (v, btn) => { try { await navigator.clipboard.writeText(v); toast('Copié'); } catch { toast('Sélectionne le numéro pour le copier', true); } };
  const edit = () => {
    const msg = h('textarea', { id: 'dn-msg', rows: 6, maxlength: 5000 }, d.message || '');
    const rows = h('div', { class: 'stack' });
    const rowEl = (m = {}) => {
      const label = h('input', { 'aria-label': 'Intitulé (ex. Orange Money)', placeholder: 'Intitulé (ex. Orange Money)', maxlength: 80, value: m.label || '' });
      const value = h('input', { 'aria-label': 'Numéro ou coordonnées', placeholder: 'Numéro ou coordonnées', maxlength: 200, value: m.value || '' });
      const r = h('div', { class: 'grid2 row-edit' }, label, value, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Retirer cette ligne', onclick: () => r.remove() }, icon('trash')));
      r.get = () => ({ label: label.value.trim(), value: value.value.trim() });
      return r;
    };
    methods.forEach((m) => rows.append(rowEl(m)));
    let posterPath = d.poster_path, newFile = null;
    const pf = h('input', { type: 'file', id: 'dn-poster', accept: 'image/*', onchange: () => { newFile = pf.files[0] || null; } });
    const rmBox = h('input', { type: 'checkbox', id: 'dn-rm' });
    const rm = h('label', { class: 'check' }, rmBox, 'Retirer l\'affiche actuelle');
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
      err.textContent = '';
      try {
        const ms = [...rows.children].map((r) => r.get()).filter((m) => m.label || m.value);
        if (ms.some((m) => !m.label || !m.value)) { err.textContent = 'Chaque ligne a besoin d\'un intitulé et d\'un numéro.'; return; }
        let np = posterPath;
        if (newFile) {
          if (newFile.size > 10 * 1024 * 1024) { err.textContent = 'L\'affiche dépasse 10 Mo.'; return; }
          np = `poster/${crypto.randomUUID()}-${slug(newFile.name)}`; await api.uploadTo('site', np, newFile);
        } else if (d.poster_path && rmBox.checked) np = null;
        await api.saveDonation({ message: msg.value.trim(), methods: ms, poster_path: np });
        if (d.poster_path && np !== d.poster_path) await api.removeFiles('site', [d.poster_path]);
        close(); toast('Section enregistrée'); ctx.rerender();
      } catch (e) { err.textContent = e.message; }
    }) }, 'Enregistrer');
    const close = openModal('Modifier « Soutenir l\'œuvre »', h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'dn-msg' }, 'Texte d\'encouragement'), msg),
      h('div', { class: 'stack' }, h('strong', null, 'Numéros et coordonnées'), rows, h('button', { class: 'btn sm', type: 'button', onclick: () => rows.append(rowEl()) }, icon('plus'), 'Ajouter un numéro')),
      h('div', { class: 'field' }, h('label', { for: 'dn-poster' }, 'Affiche (image)'), pf, d.poster_path ? rm : null),
      h('p', { class: 'hint' }, 'Chaque modification est enregistrée avec le nom de la personne qui l\'a faite ; seul le fondateur peut consulter cet historique.'),
      err, h('div', { class: 'row end' }, save)), { wide: true });
  };
  const history = async () => {
    const rows = await api.donationAudit();
    const names = Object.fromEntries((await api.directory()).map((m) => [m.id, `${m.prenoms} ${m.nom}`]));
    openModal('Historique des modifications', rows.length ? h('div', { class: 'stack' }, rows.map((r) => h('div', { class: 'card small stack' },
      h('strong', null, `${fmtDateTime(r.changed_at)} · ${names[r.changed_by] || 'Inconnu'}`),
      h('div', { class: 'muted' }, 'Avant : ' + ((r.old_data.methods || []).map((m) => `${m.label} ${m.value}`).join(' ; ') || 'aucun numéro')),
      h('div', null, 'Après : ' + ((r.new_data.methods || []).map((m) => `${m.label} ${m.value}`).join(' ; ') || 'aucun numéro'))))) : h('p', { class: 'muted' }, 'Aucune modification.'), { wide: true });
  };
  const acts = [can('donations') ? h('button', { class: 'btn', type: 'button', onclick: edit }, icon('edit'), 'Modifier') : null,
    state.me.is_super ? h('button', { class: 'btn ghost', type: 'button', onclick: history }, icon('clock'), 'Historique') : null].filter(Boolean);
  return h('div', { class: 'stack lg' }, pageHead('Soutenir l\'œuvre', 'Ton don aide l\'École des Lumières à poursuivre sa mission.', ...acts),
    d.message ? h('div', { class: 'card about-text' }, ...linkify(d.message)) : null,
    methods.length ? h('div', { class: 'stack' }, methods.map((m) => h('div', { class: 'card method' }, h('div', null, h('div', { class: 'muted small' }, m.label), h('div', { class: 'num' }, m.value)),
      h('button', { class: 'btn sm', type: 'button', onclick: () => copy(m.value) }, icon('copy'), 'Copier')))) : null,
    poster,
    !d.message && !methods.length && !d.poster_path ? h('p', { class: 'muted' }, 'Les modalités de don seront bientôt publiées.') : null,
    h('p', { class: 'hint' }, 'Vérifie toujours le numéro ici même, dans l\'application, avant d\'envoyer un don : personne ne te demandera de le faire par message privé.'));
}
