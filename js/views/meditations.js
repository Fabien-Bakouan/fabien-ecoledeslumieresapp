import { h, icon, toast, busy, openModal, confirmBox, fmtShort, fullName, norm, debounce } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { backButton, avatar, pageDesc } from '../ui.js';
import { richEditor, renderRich, richToText } from '../rich.js';
import { exportWord, exportPdf } from '../export-doc.js';
import { bibleVersePicker } from '../bible.js';

let tab = 'mine';
const excerpt = (m, n = 150) => { const t = richToText(m.body); return t.slice(0, n) + (t.length > n ? '…' : ''); };

/** Mon espace méditation : écrire, insérer des versets, surligner, partager, exporter. */
export async function meditationsView(ctx) {
  if (ctx.param === 'nouvelle') return editorView(ctx, null);
  if (ctx.param && ctx.param.endsWith('/modifier')) {
    const m = await api.getMeditation(ctx.param.split('/')[0]);
    if (!m || m.owner_id !== state.userId) { location.hash = '#/meditations'; return h('div'); }
    return editorView(ctx, m);
  }
  if (ctx.param) return readView(ctx, ctx.param);

  const [all, dir] = await Promise.all([api.listMeditations(), api.directory().catch(() => [])]);
  const who = (id) => dir.find((p) => p.id === id);
  const mine = all.filter((m) => m.owner_id === state.userId), shared = all.filter((m) => m.owner_id !== state.userId);
  const list = h('div', { class: 'med-list' });
  const chips = h('div', { class: 'chips' });
  const paint = () => {
    chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === tab)));
    const rows = tab === 'mine' ? mine : shared;
    list.replaceChildren(...(rows.length ? rows.map((m) => {
      const p = who(m.owner_id);
      return h('a', { class: 'med-card', href: `#/meditations/${m.id}` },
        h('div', { class: 'med-card-top' }, h('strong', { class: 'grow' }, m.title || 'Sans titre'), h('span', { class: 'muted small' }, fmtShort(m.updated_at))),
        h('p', { class: 'med-excerpt' }, excerpt(m)),
        tab === 'shared' && p ? h('div', { class: 'med-from' }, avatar(p, 'xs'), `Partagée par ${fullName(p)}`) : null);
    }) : [h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-green' }, icon('feather')),
      h('strong', null, tab === 'mine' ? 'Ta première méditation t\'attend' : 'Rien de partagé pour l\'instant'),
      h('p', { class: 'muted' }, tab === 'mine' ? 'Écris ce que Dieu te dit à travers sa Parole. Tu peux insérer des versets, surligner et mettre en couleur.' : 'Quand un frère ou une sœur partagera une méditation avec toi, elle apparaîtra ici.'),
      tab === 'mine' ? h('a', { class: 'btn primary sm', href: '#/meditations/nouvelle' }, icon('plus'), 'Écrire une méditation') : null)]));
  };
  [['mine', `Mes méditations (${mine.length})`], ['shared', `Partagées avec moi (${shared.length})`]].forEach(([k, l]) => chips.append(h('button', { type: 'button', class: 'chip', dataset: { k }, onclick: () => { tab = k; paint(); } }, l)));
  paint();
  return h('div', { class: 'stack lg' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Mes méditations'), pageDesc('Mes méditations', 'Ton carnet personnel avec la Parole. Toi seul le vois, sauf ce que tu partages.')),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/bible' }, icon('book'), 'La Bible'), h('a', { class: 'btn primary', href: '#/meditations/nouvelle' }, icon('plus'), 'Nouvelle méditation'))),
    chips, list);
}

async function readView(ctx, id) {
  const [m, dir] = await Promise.all([api.getMeditation(id), api.directory().catch(() => [])]);
  if (!m) return h('div', { class: 'stack lg' }, backButton('#/meditations'), h('div', { class: 'empty' }, 'Cette méditation n\'existe plus ou ne t\'est plus partagée.'));
  const own = m.owner_id === state.userId;
  const author = dir.find((p) => p.id === m.owner_id);
  const doc = { title: m.title || 'Méditation', sub: [author ? fullName(author) : '', `le ${fmtShort(m.updated_at)}`].filter(Boolean).join(' · '), html: m.body };
  const sharedBox = h('div', { class: 'med-shared' });
  const paintShares = async () => {
    if (!own) return;
    const sh = await api.meditationShares(id).catch(() => []);
    sharedBox.replaceChildren(...(sh.length ? [h('span', { class: 'muted small' }, 'Partagée avec :'), ...sh.map((s) => { const p = dir.find((x) => x.id === s.user_id); return h('span', { class: 'share-chip' }, p ? fullName(p) : 'Membre',
      h('button', { type: 'button', 'aria-label': 'Ne plus partager avec cette personne', onclick: async () => { try { await api.unshareMeditation(id, s.user_id); paintShares(); } catch (e) { toast(e.message, true); } } }, icon('x'))); })] : []));
  };
  paintShares();
  return h('div', { class: 'stack lg' },
    h('div', { class: 'row between' }, backButton('#/meditations'),
      h('div', { class: 'row' },
        own ? h('a', { class: 'btn sm', href: `#/meditations/${id}/modifier` }, icon('edit'), 'Modifier') : null,
        own ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => shareModal(m, dir, paintShares) }, icon('send'), 'Partager') : null)),
    h('article', { class: 'reading' },
      h('div', { class: 'eyebrow' }, own ? 'Ma méditation' : `Méditation de ${author ? fullName(author) : 'un membre'}`),
      h('h1', null, doc.title), h('p', { class: 'muted small' }, doc.sub), renderRich(m.body),
      h('div', { class: 'reading-foot' },
        h('button', { class: 'btn xs', type: 'button', onclick: () => exportPdf(doc) }, icon('download'), 'PDF'),
        h('button', { class: 'btn xs', type: 'button', onclick: () => exportWord(doc) }, icon('download'), 'Word'),
        h('span', { class: 'grow' }),
        own ? h('button', { class: 'btn xs ghost danger', type: 'button', onclick: async () => {
          if (await confirmBox('Supprimer définitivement cette méditation ? Les personnes avec qui tu l\'as partagée ne la verront plus.', 'Supprimer')) { try { await api.deleteMeditation(id); toast('Méditation supprimée'); location.hash = '#/meditations'; } catch (e) { toast(e.message, true); } }
        } }, icon('trash'), 'Supprimer') : null)),
    sharedBox);
}

function shareModal(m, dir, done) {
  const people = dir.filter((p) => p.id !== state.userId);
  const sel = new Set();
  const q = h('input', { type: 'search', placeholder: 'Rechercher un frère ou une sœur…', 'aria-label': 'Rechercher' });
  const box = h('div', { class: 'checklist' });
  const go = h('button', { class: 'btn primary', type: 'button', disabled: true }, icon('send'), 'Partager');
  const draw = () => { const n = norm(q.value); box.replaceChildren(...people.filter((p) => !n || norm(fullName(p)).includes(n)).map((p) => h('label', { class: 'check person-check' },
    h('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => { e.target.checked ? sel.add(p.id) : sel.delete(p.id); go.disabled = !sel.size; go.lastChild.textContent = sel.size ? `Partager (${sel.size})` : 'Partager'; } }), avatar(p, 'xs'), fullName(p)))); };
  q.addEventListener('input', debounce(draw, 120)); draw();
  go.onclick = () => busy(go, async () => { if (!(await confirmBox(`Partager cette méditation avec ${sel.size} personne${sel.size > 1 ? 's' : ''} ?`, 'Partager'))) return; try { const n = await api.shareMeditation(m.id, [...sel]); close(); toast(n ? `Partagée : ${n} personne${n > 1 ? 's' : ''} prévenue${n > 1 ? 's' : ''} 🙏` : 'Déjà partagée avec ces personnes'); done(); } catch (e) { toast(e.message, true); } });
  const close = openModal('Partager ma méditation', h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'Les personnes choisies pourront la lire et l\'exporter, sans pouvoir la modifier. Elles reçoivent une notification.'),
    q, box, h('div', { class: 'row end' }, go)));
}

function editorView(ctx, m) {
  const title = h('input', { id: 'me-t', maxlength: 200, value: m?.title || '', placeholder: 'Ex. Dieu prend soin de moi' });
  let initial = m?.body || '';
  const pv = state.pendingVerse; state.pendingVerse = null;
  if (!m && pv) initial = `<blockquote class="verse">${pv.text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}<br><span class="verse-ref">${pv.ref.replace(/[&<>]/g, '')}</span></blockquote><p><br></p>`;
  const ed = richEditor(initial, { placeholder: 'Qu\'est-ce que Dieu te dit à travers ce passage ? Sélectionne un mot pour le surligner ou le mettre en couleur.', onVerse: bibleVersePicker });
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    const body = ed.value;
    if (!richToText(body).trim() && !title.value.trim()) { err.textContent = 'Écris au moins quelques mots.'; return; }
    try {
      const r = await api.saveMeditation({ id: m?.id, title: title.value.trim(), body, owner_id: state.userId });
      toast('Méditation enregistrée'); location.hash = `#/meditations/${r.id}`;
    } catch (e) { err.textContent = e.message; }
  }) }, icon('check'), 'Enregistrer');
  return h('div', { class: 'stack lg' },
    h('div', { class: 'row between' }, backButton(m ? `#/meditations/${m.id}` : '#/meditations'), h('strong', null, m ? 'Modifier ma méditation' : 'Nouvelle méditation'), h('span')),
    h('section', { class: 'card stack' },
      h('div', { class: 'field' }, h('label', { for: 'me-t' }, 'Titre'), title),
      ed.node,
      h('p', { class: 'hint' }, 'Astuce : le bouton « Verset » ouvre la Bible (Louis Segond ou King James) pour insérer un ou plusieurs versets.'),
      err, h('div', { class: 'row end' }, save)));
}
