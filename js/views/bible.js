import { h, icon, toast } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { VERSIONS, SHORT, BOOKS, bookName, loadBook, refLabel, parseRef, searchBible } from '../bible.js';
import { HIGHLIGHTS } from '../rich.js';
import { LANG } from '../i18n.js';

const POS_KEY = 'edl-bible-pos';
const DEF_V = LANG === 'en' ? 'kjv' : 'lsg';
const readPos = () => { try { return { version: DEF_V, b: 43, c: 1, ...JSON.parse(localStorage.getItem(POS_KEY) || '{}') }; } catch { return { version: DEF_V, b: 43, c: 1 }; } };

/** La Bible : lecture, recherche, surlignage, envoi d'un passage dans une méditation. */
export async function bibleView(ctx) {
  let { version, b, c } = readPos();
  if (ctx.param) { const [v, bb, cc] = ctx.param.split('/'); if (VERSIONS[v]) version = v; if (+bb >= 1 && +bb <= 66) b = +bb; if (+cc >= 1) c = +cc; }
  let verses = [], hl = new Map(), focus = null;
  const sel = new Set();

  const verSel = h('select', { 'aria-label': 'Version de la Bible' }, Object.entries(SHORT).map(([k, l]) => h('option', { value: k }, l)));
  const bookSel = h('select', { 'aria-label': 'Livre' });
  const chSel = h('select', { 'aria-label': 'Chapitre' });
  const q = h('input', { type: 'search', placeholder: 'Jean 3:16, Psaume 23 ou un mot (ex. lumière)', 'aria-label': 'Rechercher dans la Bible', autocomplete: 'off', enterkeyhint: 'search' });
  const title = h('h2', { class: 'bible-title' });
  const credit = h('p', { class: 'muted small center' });
  const text = h('div', { class: 'bible-text', lang: version === 'kjv' ? 'en' : 'fr' });
  const results = h('div', { class: 'bible-results', hidden: true });
  const bar = h('div', { class: 'bible-bar', hidden: true });
  const prev = h('button', { class: 'btn', type: 'button', onclick: () => step(-1) }, icon('back'), 'Précédent');
  const next = h('button', { class: 'btn', type: 'button', onclick: () => step(1) }, 'Suivant', icon('chevron'));

  const paintBooks = () => bookSel.replaceChildren(
    h('optgroup', { label: version === 'kjv' ? 'Old Testament' : 'Ancien Testament' }, BOOKS.slice(0, 39).map((_, i) => h('option', { value: i + 1 }, bookName(i + 1, version)))),
    h('optgroup', { label: version === 'kjv' ? 'New Testament' : 'Nouveau Testament' }, BOOKS.slice(39).map((_, i) => h('option', { value: i + 40 }, bookName(i + 40, version)))));

  async function load() {
    verSel.value = version; paintBooks(); bookSel.value = String(b);
    text.setAttribute('lang', version === 'kjv' ? 'en' : 'fr');
    credit.textContent = version === 'kjv' ? 'King James Version (1769), domaine public.' : 'Bible Louis Segond 1910, domaine public.';
    text.replaceChildren(h('p', { class: 'muted' }, 'Chargement…'));
    try {
      const book = await loadBook(version, b);
      if (c > book.length) c = book.length; if (c < 1) c = 1;
      chSel.replaceChildren(...book.map((_, i) => h('option', { value: i + 1 }, String(i + 1))));
      chSel.value = String(c);
      verses = book[c - 1] || [];
      localStorage.setItem(POS_KEY, JSON.stringify({ version, b, c }));
      title.textContent = `${bookName(b, version)} ${c}`;
      prev.disabled = b === 1 && c === 1; next.disabled = b === 66 && c === book.length;
      sel.clear(); hl = new Map();
      paint();
      api.chapterHighlights(version, b, c).then((rows) => { hl = new Map(rows.map((r) => [r.verse, r.color])); paint(); }).catch(() => {});
      if (focus) { const f = focus; focus = null; requestAnimationFrame(() => { const e = text.querySelector(`[data-v="${f}"]`); if (e) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.add('flash'); } }); }
      else window.scrollTo({ top: 0 });
    } catch (e) { text.replaceChildren(h('p', { class: 'err' }, 'Impossible de charger ce livre. Vérifie ta connexion.')); }
  }
  function paint() {
    text.replaceChildren(...verses.map((t, i) => {
      const v = i + 1;
      return h('span', { class: ['vs', hl.get(v) || '', sel.has(v) ? 'sel' : ''].join(' ').trim(), dataset: { v }, role: 'button', tabindex: '0',
        onclick: () => toggle(v), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(v); } } }, h('sup', null, v), t, ' ');
    }));
    paintBar();
  }
  function toggle(v) { sel.has(v) ? sel.delete(v) : sel.add(v); text.querySelector(`[data-v="${v}"]`).classList.toggle('sel', sel.has(v)); paintBar(); }
  const picked = () => [...sel].sort((x, y) => x - y);
  const pickedText = () => { const vs = picked(); return vs.map((v) => (vs.length > 1 ? `${v} ` : '') + verses[v - 1]).join(' '); };
  function paintBar() {
    bar.hidden = !sel.size;
    if (!sel.size) return;
    bar.replaceChildren(
      h('div', { class: 'bible-bar-top' }, h('strong', { class: 'grow' }, refLabel(version, b, c, sel)), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Tout désélectionner', onclick: () => { sel.clear(); paint(); } }, icon('x'))),
      h('div', { class: 'bible-bar-row' },
        ...HIGHLIGHTS.map(([cls, label]) => h('button', { type: 'button', class: `swatch ${cls}`, 'aria-label': `Surligner en ${label}`, title: label, onclick: () => highlight(cls) })),
        h('button', { type: 'button', class: 'swatch none', 'aria-label': 'Enlever le surlignage', title: 'Enlever', onclick: () => highlight(null) }, icon('x'))),
      h('div', { class: 'bible-bar-row' },
        h('button', { class: 'btn sm', type: 'button', onclick: copy }, icon('copy'), 'Copier'),
        h('button', { class: 'btn sm primary', type: 'button', onclick: meditate }, icon('feather'), 'Méditer ce passage')));
  }
  async function highlight(color) {
    const vs = picked();
    try { await api.setHighlights(version, b, c, vs, color); vs.forEach((v) => (color ? hl.set(v, color) : hl.delete(v))); sel.clear(); paint(); toast(color ? 'Surligné' : 'Surlignage enlevé'); }
    catch (e) { toast(e.message, true); }
  }
  async function copy() {
    const s = `« ${pickedText()} » ${refLabel(version, b, c, sel)}`;
    try { await navigator.clipboard.writeText(s); toast('Passage copié'); } catch { toast('Copie impossible sur cet appareil', true); }
  }
  function meditate() {
    state.pendingVerse = { text: pickedText(), ref: refLabel(version, b, c, sel) };
    location.hash = '#/meditations/nouvelle';
  }
  async function step(d) {
    const book = await loadBook(version, b);
    if (d < 0) { if (c > 1) c--; else if (b > 1) { b--; c = (await loadBook(version, b)).length; } }
    else if (c < book.length) c++; else if (b < 66) { b++; c = 1; }
    load();
  }
  async function search() {
    const s = q.value.trim(); if (!s) { results.hidden = true; return; }
    const r = parseRef(s);
    if (r && /\d/.test(s)) { b = r.b; c = r.c; focus = r.v1; results.hidden = true; q.blur(); return load(); }
    if (r && !/\s/.test(s) && s.length <= 4) { b = r.b; c = 1; results.hidden = true; return load(); }
    if (s.length < 3) { toast('Écris au moins 3 lettres', true); return; }
    results.hidden = false;
    const prog = h('p', { class: 'muted small' }, 'Recherche en cours…');
    results.replaceChildren(prog);
    const found = await searchBible(version, s, { limit: 100, onProgress: (n) => { prog.textContent = `Recherche en cours… ${Math.round(n / 66 * 100)} %`; } });
    results.replaceChildren(
      h('div', { class: 'row between' }, h('strong', null, found.length ? `${found.length >= 100 ? '100 premiers' : found.length} résultat${found.length > 1 ? 's' : ''} pour « ${s} »` : `Aucun résultat pour « ${s} »`),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { results.hidden = true; } }, icon('x'), 'Fermer')),
      ...found.map((f) => h('button', { type: 'button', class: 'bible-hit', onclick: () => { b = f.b; c = f.c; focus = f.v; results.hidden = true; load(); } },
        h('span', { class: 'hit-ref' }, `${bookName(f.b, version)} ${f.c}:${f.v}`), h('span', null, f.t))));
  }

  verSel.onchange = () => { version = verSel.value; load(); };
  bookSel.onchange = () => { b = +bookSel.value; c = 1; load(); };
  chSel.onchange = () => { c = +chSel.value; load(); };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });

  const node = h('div', { class: 'stack lg bible' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'La Bible'), h('p', null, 'Touche un verset pour le surligner, le copier ou en faire une méditation.')),
      h('a', { class: 'btn', href: '#/meditations' }, icon('feather'), 'Mes méditations')),
    h('div', { class: 'bible-tools' },
      h('div', { class: 'search-box' }, icon('search'), q, h('button', { class: 'btn sm primary', type: 'button', onclick: search }, 'Chercher')),
      h('div', { class: 'bible-sel' }, verSel, bookSel, chSel)),
    results,
    h('article', { class: 'bible-page' }, title, text, h('div', { class: 'bible-nav' }, prev, next)),
    bar,
    credit);
  await load();
  return node;
}
