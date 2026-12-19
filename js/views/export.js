import { LOCALE } from '../i18n.js';
import { h, icon, toast, busy, empty, norm, fullName, fmtDate, debounce, age } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';

const CDN = {
  pdf: ['https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'],
  xlsx: ['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'],
  docx: ['https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'],
};
const loaded = {};
const loadScript = (src) => (loaded[src] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Impossible de charger l\'outil d\'export. Vérifie ta connexion.')); document.head.append(s); }));
const loadLib = async (k) => { for (const s of CDN[k]) await loadScript(s); };

const roleOf = (m) => m.is_super ? 'Fondateur' : m.role === 'admin' ? 'Administrateur' : 'Membre';
/** [clé, libellé, fonction de valeur, coché par défaut] ; nom et prénoms sont toujours inclus. */
const FIELDS = [
  ['email', 'E-mail', (m) => m.email, false],
  ['birth', 'Date de naissance', (m) => m.birth_date ? fmtDate(m.birth_date) : '', true],
  ['age', 'Âge', (m) => { const a = age(m.birth_date); return a === null ? '' : String(a); }, false],
  ['nat', 'Nationalité', (m) => m.nationality, false],
  ['res', 'Pays de résidence', (m) => m.residence_country, false],
  ['c1', 'Contact 1', (m) => m.contact1, false],
  ['c2', 'Contact 2', (m) => m.contact2, false],
  ['prof', 'Profession', (m) => m.profession, true],
  ['etu', 'Études', (m) => m.etudes, true],
  ['ba', 'Né(e) de nouveau', (m) => m.born_again, false],
  ['min', 'Ministère', (m) => m.ministere, true],
  ['se', 'Service à l\'église', (m) => m.service_eglise, false],
  ['ss', 'Service dans la société', (m) => m.service_societe, false],
  ['com', 'Commissions', (m) => m.commissions, false],
  ['role', 'Rôle', roleOf, false],
  ['about', 'Un mot sur moi', (m) => m.about, false],
];
const SORTS = [['nom', 'Nom (A → Z)'], ['prenoms', 'Prénoms (A → Z)'], ['birth', 'Date de naissance (du plus âgé au plus jeune)'], ['res', 'Pays de résidence'], ['created', 'Date d\'inscription'], ['manual', 'Ordre que je définis moi-même']];
const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' });
const sorters = { nom: (a, b) => cmp(a.nom, b.nom) || cmp(a.prenoms, b.prenoms), prenoms: (a, b) => cmp(a.prenoms, b.prenoms) || cmp(a.nom, b.nom),
  birth: (a, b) => cmp(a.birth_date || '9999', b.birth_date || '9999'), res: (a, b) => cmp(a.residence_country || '\uffff', b.residence_country || '\uffff') || cmp(a.nom, b.nom),
  created: (a, b) => cmp(a.created_at, b.created_at) };

export async function exportPanel() {
  const members = await api.membersExport();
  if (!members.length) return empty('Aucun membre à exporter.');
  const picked = new Set(members.map((m) => m.id));
  const fields = new Set(FIELDS.filter((f) => f[3]).map((f) => f[0]));
  let sort = 'nom', order = members.slice().sort(sorters.nom), title = 'Liste des membres de l\'École des Lumières';

  const q = h('input', { type: 'search', placeholder: 'Rechercher un membre…', 'aria-label': 'Rechercher un membre à exporter' });
  const box = h('div', { class: 'checklist' });
  const countEl = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const preview = h('div', { class: 'table-wrap' });
  const drawBox = () => {
    const nq = norm(q.value);
    box.replaceChildren(...members.filter((m) => !nq || norm(`${m.prenoms} ${m.nom}`).includes(nq)).sort(sorters.nom).map((m) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: picked.has(m.id), onchange: (e) => { e.target.checked ? picked.add(m.id) : picked.delete(m.id); sync(); } }), fullName(m))));
  };
  const setAll = (v) => { members.forEach((m) => (v ? picked.add(m.id) : picked.delete(m.id))); drawBox(); sync(); };
  const current = () => order.filter((m) => picked.has(m.id));
  function resort() { if (sort !== 'manual') order = members.slice().sort(sorters[sort]); }
  function sync() {
    // les nouveaux cochés doivent exister dans `order`
    resort(); countEl.textContent = `${picked.size} membre${picked.size > 1 ? 's' : ''} sélectionné${picked.size > 1 ? 's' : ''} sur ${members.length}`; drawPreview();
  }
  function move(id, d) {
    sort = 'manual'; sortSel.value = 'manual';
    const vis = current(), i = vis.findIndex((m) => m.id === id), j = i + d; if (j < 0 || j >= vis.length) return;
    const a = order.indexOf(vis[i]), b = order.indexOf(vis[j]); [order[a], order[b]] = [order[b], order[a]]; drawPreview();
  }
  const cols = () => [['N°', null], ['Nom', (m) => m.nom], ['Prénoms', (m) => m.prenoms], ...FIELDS.filter((f) => fields.has(f[0])).map((f) => [f[1], f[2]])];
  function table() { const c = cols().slice(1); const rows = current().map((m, i) => [String(i + 1), ...c.map(([, fn]) => String(fn(m) ?? ''))]); return { head: ['N°', ...c.map((x) => x[0])], rows }; }
  function drawPreview() {
    const { head, rows } = table(); const vis = current();
    preview.replaceChildren(h('table', { class: 'pv' }, h('thead', null, h('tr', null, head.map((t) => h('th', null, t)), h('th', null, 'Ordre'))),
      h('tbody', null, rows.slice(0, 200).map((r, i) => h('tr', null, r.map((c) => h('td', null, c)), h('td', null,
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Monter', onclick: () => move(vis[i].id, -1) }, icon('up')),
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Descendre', onclick: () => move(vis[i].id, 1) }, icon('down'))))))));
  }
  const sortSel = h('select', { id: 'ex-sort', 'aria-label': 'Trier par' }, SORTS.map(([v, l]) => h('option', { value: v }, l)));
  sortSel.addEventListener('change', () => { sort = sortSel.value; if (sort !== 'manual') resort(); drawPreview(); });
  q.addEventListener('input', debounce(drawBox, 120));
  const fieldBox = h('fieldset', { class: 'stack' }, h('legend', null, 'Informations à extraire'), h('p', { class: 'hint' }, 'Le nom et les prénoms figurent toujours dans la liste.'),
    FIELDS.map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: fields.has(k), onchange: (e) => { e.target.checked ? fields.add(k) : fields.delete(k); drawPreview(); } }), l)));
  const titleIn = h('input', { id: 'ex-title', value: title, maxlength: 120, oninput: () => { title = titleIn.value; } });

  const fname = (ext) => `Membres-Ecole-des-Lumieres-${new Date().toISOString().slice(0, 10)}.${ext}`;
  const save = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const build = {
    async pdf() {
      await loadLib('pdf'); const { head, rows } = table();
      const doc = new window.jspdf.jsPDF({ orientation: head.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
      doc.setFontSize(15); doc.text(title || 'Liste des membres', 40, 42);
      doc.setFontSize(9); doc.setTextColor(110); doc.text(`${rows.length} membre(s) · exporté le ${new Date().toLocaleDateString(LOCALE)}`, 40, 58);
      doc.autoTable({ head: [head], body: rows, startY: 72, styles: { fontSize: 8.5, cellPadding: 4 }, headStyles: { fillColor: [140, 95, 10] }, margin: { left: 40, right: 40 } });
      save(doc.output('blob'), fname('pdf'));
    },
    async xlsx() {
      await loadLib('xlsx'); const { head, rows } = table(); const X = window.XLSX;
      const ws = X.utils.aoa_to_sheet([head, ...rows.map((r, i) => r.map((c, j) => (j === 0 ? i + 1 : c)))]);
      ws['!cols'] = head.map((t, j) => ({ wch: Math.min(40, Math.max(t.length, ...rows.map((r) => String(r[j] || '').length)) + 2) }));
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Membres'); X.writeFile(wb, fname('xlsx'));
    },
    async docx() {
      await loadLib('docx'); const D = window.docx; const { head, rows } = table();
      const cell = (t, bold) => new D.TableCell({ children: [new D.Paragraph({ children: [new D.TextRun({ text: String(t), bold, size: 18 })] })], margins: { top: 40, bottom: 40, left: 80, right: 80 } });
      const t = new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ tableHeader: true, children: head.map((x) => cell(x, true)) }), ...rows.map((r) => new D.TableRow({ children: r.map((c) => cell(c, false)) }))] });
      const doc = new D.Document({ sections: [{ properties: { page: { size: { orientation: head.length > 6 ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT } } },
        children: [new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, children: [new D.TextRun({ text: title || 'Liste des membres' })] }), new D.Paragraph({ children: [new D.TextRun({ text: `${rows.length} membre(s) · exporté le ${new Date().toLocaleDateString(LOCALE)}`, size: 18, color: '666666' })] }), t] }] });
      save(await D.Packer.toBlob(doc), fname('docx'));
    },
  };
  const go = (k, label) => { const b = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(b, async () => {
    if (!picked.size) { toast('Sélectionne au moins un membre.', true); return; }
    try { await build[k](); await api.logExport(picked.size, [...fields]).catch(() => {}); toast('Fichier prêt : regarde dans tes téléchargements'); } catch (e) { toast(e.message, true); }
  }) }, icon('download'), label); return b; };

  drawBox(); sync();
  const root = h('div', { class: 'stack lg' },
    h('p', { class: 'muted' }, 'Compose ta liste : choisis les membres, les informations, l\'ordre, puis télécharge le fichier. Chaque export est enregistré (visible du fondateur seulement).'),
    h('section', { class: 'card stack' }, h('h2', null, '1. Qui ?'), h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => setAll(true) }, 'Tous'), h('button', { class: 'btn sm ghost', type: 'button', onclick: () => setAll(false) }, 'Aucun'), countEl), q, box),
    h('section', { class: 'card stack' }, h('h2', null, '2. Quelles informations ?'), fieldBox),
    h('section', { class: 'card stack' }, h('h2', null, '3. Dans quel ordre ?'), h('div', { class: 'field' }, h('label', { for: 'ex-sort' }, 'Trier par'), sortSel), h('p', { class: 'hint' }, 'Les flèches de l\'aperçu déplacent un membre : l\'ordre devient alors « défini par moi ». La colonne N° suit l\'ordre affiché.'), preview),
    h('section', { class: 'card stack' }, h('h2', null, '4. Exporter'), h('div', { class: 'field' }, h('label', { for: 'ex-title' }, 'Titre du document'), titleIn),
      h('div', { class: 'row' }, go('pdf', 'PDF'), go('docx', 'Word'), go('xlsx', 'Excel'))));
  return root;
}

export async function exportAuditPanel() {
  const rows = await api.exportAudit();
  const names = Object.fromEntries((await api.directory()).map((m) => [m.id, fullName(m)]));
  return h('div', { class: 'stack' }, h('h2', null, 'Derniers exports'), rows.length ? rows.map((r) => h('div', { class: 'card small' }, `${new Date(r.exported_at).toLocaleString(LOCALE)} · ${names[r.exported_by] || 'Inconnu'} · ${r.nb} membre(s)`)) : h('p', { class: 'muted' }, 'Aucun export pour le moment.'));
}
