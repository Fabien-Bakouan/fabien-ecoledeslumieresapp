/* « Libérer de l'espace » (Administration › Espace utilisé, Fondateur seulement).
   Vie privée : pour les fichiers des discussions, on ne montre que le type, la taille, la date et le lieu
   (« Discussion privée », « Groupe »…). Ni noms, ni texte, ni aperçu. Le message reste ; seul son fichier
   devient « Fichier expiré ». */
import { LOCALE } from '../i18n.js';
import { h, icon, toast, fmtBytes, confirmBox } from '../util.js';
import * as api from '../api.js';

const KIND = { audio: ['Note vocale', 'mic'], video: ['Vidéo', 'video'], image: ['Photo', 'image'], doc: ['Document', 'file'] };
const AGES = [[0, 'Tous les âges'], [30, 'Plus de 1 mois'], [90, 'Plus de 3 mois'], [180, 'Plus de 6 mois'], [365, 'Plus de 1 an']];
const sel = (opts, value) => { const s = h('select', null, opts.map(([v, l]) => h('option', { value: String(v) }, l))); s.value = String(value); return s; };
const day = (d) => new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });

export function freeSpaceCard(onChanged) {
  const kindSel = sel([['', 'Tous les types'], ['audio', 'Notes vocales'], ['video', 'Vidéos'], ['image', 'Photos'], ['doc', 'Documents']], '');
  const ageSel = sel(AGES, 0);
  const list = h('div', { class: 'fs-list' });
  const total = h('span', { class: 'muted small' });
  const delBtn = h('button', { class: 'btn sm danger', type: 'button', disabled: true }, icon('trash'), 'Supprimer la sélection');
  let rows = [];
  const chosen = () => rows.filter((r) => r.box.checked);
  const paintSel = () => { const c = chosen(); const b = c.reduce((s, r) => s + (r.f.size || 0), 0); delBtn.disabled = !c.length; total.textContent = c.length ? `${c.length} fichier${c.length > 1 ? 's' : ''} · ${fmtBytes(b)}` : ''; };

  async function load() {
    list.replaceChildren(h('div', { class: 'muted small' }, 'Chargement…'));
    try {
      const files = await api.bigFiles(+ageSel.value, kindSel.value || null);
      rows = files.map((f) => {
        const [label, ic] = KIND[f.kind] || KIND.doc;
        const box = h('input', { type: 'checkbox', disabled: f.reported, 'aria-label': `Choisir ce fichier (${label}, ${fmtBytes(f.size)})` });
        box.addEventListener('change', paintSel);
        const view = !f.private && f.path ? h('a', { class: 'btn xs ghost', target: '_blank', rel: 'noopener noreferrer', 'aria-disabled': 'true' }, icon('eye'), 'Voir') : null;
        if (view) api.fileUrl(f.bucket, f.path).then((u) => { view.href = u; view.removeAttribute('aria-disabled'); }).catch(() => view.remove());
        const node = h('label', { class: 'fs-row' + (f.reported ? ' kept' : '') }, box, h('span', { class: 'file-ico ' + (f.kind === 'doc' ? 'file' : f.kind) }, icon(ic)),
          h('span', { class: 'fs-mid' }, h('strong', { class: 'fs-t' }, f.title || label), h('span', { class: 'muted small fs-sub' },
            [f.place, day(f.created_at), f.reported ? 'gardé : cité dans un signalement' : null].filter(Boolean).join(' · '))),
          h('span', { class: 'fs-right' }, h('span', { class: 'fs-size' }, fmtBytes(f.size)), view));
        return { f, box, node };
      });
      list.replaceChildren(...(rows.length ? rows.map((r) => r.node) : [h('div', { class: 'muted small' }, 'Aucun fichier pour ces critères.')]));
    } catch (e) { list.replaceChildren(h('div', { class: 'notice-warn' }, e.message)); }
    paintSel();
  }
  delBtn.addEventListener('click', async () => {
    const c = chosen(); if (!c.length) return;
    const b = c.reduce((s, r) => s + (r.f.size || 0), 0);
    if (!(await confirmBox(`Supprimer définitivement ${c.length} fichier${c.length > 1 ? 's' : ''} (${fmtBytes(b)}) ? Les messages restent, mais ces fichiers deviendront « Fichier expiré » pour tout le monde.`, 'Supprimer'))) return;
    try { const r = await api.deleteFiles(c.map((x) => x.f.id)); toast(`${r.deleted} fichier${r.deleted > 1 ? 's' : ''} supprimé${r.deleted > 1 ? 's' : ''} · ${fmtBytes(r.bytes)} libérés`); await load(); onChanged && onChanged(); }
    catch (e) { toast(e.message, true); }
  });
  kindSel.addEventListener('change', load); ageSel.addEventListener('change', load);

  // Nettoyage par ancienneté (fichiers des discussions seulement)
  const kinds = Object.entries(KIND).map(([k, [l]]) => { const cb = h('input', { type: 'checkbox', value: k, checked: k === 'audio' || k === 'video' }); return { k, node: h('label', { class: 'check-inline' }, cb, ' ', l), cb }; });
  const oldSel = sel([[90, 'Plus de 3 mois'], [180, 'Plus de 6 mois'], [365, 'Plus de 1 an'], [730, 'Plus de 2 ans']], 180);
  const result = h('div', { class: 'fs-result' });
  const pickedKinds = () => kinds.filter((x) => x.cb.checked).map((x) => x.k);
  async function estimate() {
    result.replaceChildren();
    if (!pickedKinds().length) { result.append(h('span', { class: 'muted small' }, 'Coche au moins un type de fichier.')); return; }
    try {
      const r = await api.cleanOldFiles(+oldSel.value, pickedKinds(), true);
      if (!r.count) { result.append(h('span', { class: 'muted small' }, 'Aucun fichier ne correspond.')); return; }
      result.append(h('span', null, `${r.count} fichier${r.count > 1 ? 's' : ''} · ${fmtBytes(r.bytes)} à libérer`),
        h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
          if (!(await confirmBox(`Effacer ${r.count} fichier${r.count > 1 ? 's' : ''} des discussions (${fmtBytes(r.bytes)}) ? Les messages restent, mais ces fichiers deviendront « Fichier expiré ». C'est définitif.`, 'Effacer'))) return;
          try { const d = await api.cleanOldFiles(+oldSel.value, pickedKinds(), false); toast(`${d.deleted} fichier${d.deleted > 1 ? 's' : ''} effacé${d.deleted > 1 ? 's' : ''} · ${fmtBytes(d.bytes)} libérés`); result.replaceChildren(); load(); onChanged && onChanged(); }
          catch (e) { toast(e.message, true); }
        } }, icon('trash'), 'Effacer ces fichiers'));
    } catch (e) { result.append(h('span', { class: 'notice-warn' }, e.message)); }
  }

  load();
  return h('div', { class: 'card stack' },
    h('strong', null, 'Libérer de l\'espace'),
    h('p', { class: 'muted small' }, 'Les plus gros fichiers d\'abord. Pour les fichiers des discussions, tu vois seulement le type, la taille, la date et le lieu : ni les noms, ni les messages, ni d\'aperçu. Quand tu supprimes un fichier, le message reste et affiche « Fichier expiré ». Les fichiers cités dans un signalement sont gardés.'),
    h('div', { class: 'row wrap' }, kindSel, ageSel),
    list,
    h('div', { class: 'row between wrap' }, total, delBtn),
    h('hr', { class: 'sep' }),
    h('strong', null, 'Nettoyer les vieux fichiers des discussions'),
    h('p', { class: 'muted small' }, 'Efface d\'un coup les fichiers lourds anciens des discussions privées, des groupes et des commissions. Le texte des messages est gardé.'),
    h('div', { class: 'row wrap' }, ...kinds.map((x) => x.node)),
    h('div', { class: 'row wrap' }, oldSel, h('button', { class: 'btn sm', type: 'button', onclick: estimate }, icon('search'), 'Calculer')),
    result);
}
