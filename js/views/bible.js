import { h, icon, toast, openModal, scrollToTop } from '../util.js';
import { pageDesc } from '../ui.js';
import { dailyVerse, heroLights } from './home.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { VERSIONS, SHORT, isEn, BOOKS, bookName, loadBook, refLabel, parseRef, searchBible } from '../bible.js';
import { HIGHLIGHTS } from '../rich.js';
import { LANG } from '../i18n.js';

const POS_KEY = 'edl-bible-pos', PREF_KEY = 'edl-bible-prefs';
const readPrefs = () => { try { return { size: 1.14, theme: 'light', ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }; } catch { return { size: 1.14, theme: 'light' }; } };
const CAT = (n) => (n <= 5 ? 'loi' : n <= 17 ? 'hist' : n <= 22 ? 'poe' : n <= 39 ? 'proph' : n <= 43 ? 'evang' : n === 44 ? 'actes' : n <= 65 ? 'epit' : 'apo');
const CAT_LABEL = { loi: 'Loi', hist: 'Histoire', poe: 'Poésie et sagesse', proph: 'Prophètes', evang: 'Évangiles', actes: 'Actes', epit: 'Épîtres', apo: 'Apocalypse' };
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
  const bookLabel = h('div', { class: 'bible-book-label' });
  const prefs = readPrefs();
  const page = h('article', { class: `bible-page rt-${prefs.theme}` });
  const progress = h('div', { class: 'bible-progress', 'aria-hidden': 'true' }, h('span'));
  const navBook = h('button', { class: 'bnp-btn', type: 'button', onclick: () => pickBook() });
  const VER_INFO = { lsg: ['Louis Segond 1910', 'Français', 'La traduction française la plus lue, en langue classique.'],
    darby: ['Darby 1885', 'Français', 'Très proche du texte original, appréciée pour l\'étude.'],
    martin: ['David Martin 1744', 'Français', 'Traduction protestante ancienne, au style solennel.'],
    kjv: ['King James Version 1769', 'English', 'La Bible anglaise de référence.'] };
  const CREDIT = { lsg: 'Bible Louis Segond 1910, domaine public.', darby: 'Bible J.N. Darby (1885), domaine public.', martin: 'Bible David Martin (1744), domaine public.', kjv: 'King James Version (1769), domaine public.' };
  const pickVersion = () => {
    const close = openModal('Choisir une version', h('div', { class: 'ver-list', role: 'listbox', 'aria-label': 'Versions de la Bible' },
      Object.keys(VERSIONS).map((k) => { const [name, lang, desc] = VER_INFO[k] || [VERSIONS[k], '', ''];
        return h('button', { type: 'button', class: 'ver-opt' + (k === version ? ' on' : ''), role: 'option', 'aria-selected': String(k === version), onclick: () => { close(); if (k !== version) { version = k; load(); toast(`Version : ${name}`); } } },
          h('span', { class: 'ver-badge' }, SHORT[k].split(' ')[0]),
          h('span', { class: 'grow' }, h('strong', null, name), h('span', { class: 'muted small block' }, `${lang} · ${desc}`)),
          k === version ? icon('check') : null); })));
  };
  const navVer = h('button', { class: 'bnp-btn ver', type: 'button', 'aria-haspopup': 'dialog', onclick: pickVersion });
  let turn = 0;
  const credit = h('p', { class: 'muted small center' });
  const text = h('div', { class: 'bible-text', lang: isEn(version) ? 'en' : 'fr' });
  const results = h('div', { class: 'bible-results', hidden: true });
  const bar = h('div', { class: 'bible-bar', hidden: true });
  const prev = h('button', { class: 'btn', type: 'button', onclick: () => step(-1) }, icon('back'), 'Précédent');
  const next = h('button', { class: 'btn', type: 'button', onclick: () => step(1) }, 'Suivant', icon('chevron'));

  const paintBooks = () => bookSel.replaceChildren(
    h('optgroup', { label: isEn(version) ? 'Old Testament' : 'Ancien Testament' }, BOOKS.slice(0, 39).map((_, i) => h('option', { value: i + 1 }, bookName(i + 1, version)))),
    h('optgroup', { label: isEn(version) ? 'New Testament' : 'Nouveau Testament' }, BOOKS.slice(39).map((_, i) => h('option', { value: i + 40 }, bookName(i + 40, version)))));

  async function load() {
    verSel.value = version; paintBooks(); bookSel.value = String(b);
    text.setAttribute('lang', isEn(version) ? 'en' : 'fr');
    credit.textContent = CREDIT[version] || '';
    text.replaceChildren(h('p', { class: 'muted' }, 'Chargement…'));
    try {
      const book = await loadBook(version, b);
      if (c > book.length) c = book.length; if (c < 1) c = 1;
      chSel.replaceChildren(...book.map((_, i) => h('option', { value: i + 1 }, String(i + 1))));
      chSel.value = String(c);
      verses = book[c - 1] || [];
      localStorage.setItem(POS_KEY, JSON.stringify({ version, b, c }));
      title.textContent = `${bookName(b, version)} ${c}`;
      bookLabel.textContent = CAT_LABEL[CAT(b)] + (b <= 39 ? ' · Ancien Testament' : ' · Nouveau Testament');
      navBook.replaceChildren(icon('book'), `${bookName(b, version)} ${c}`, icon('chevron'));
      navVer.replaceChildren(icon('layers'), SHORT[version], icon('chevron'));
      prev.disabled = b === 1 && c === 1; next.disabled = b === 66 && c === book.length;
      sel.clear(); hl = new Map();
      paint();
      api.chapterHighlights(version, b, c).then((rows) => { hl = new Map(rows.map((r) => [r.verse, r.color])); paint(); }).catch(() => {});
      if (focus) { const f = focus; focus = null; requestAnimationFrame(() => { const e = text.querySelector(`[data-v="${f}"]`); if (e) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.add('flash'); } }); }
      else scrollToTop();
    } catch (e) { text.replaceChildren(h('p', { class: 'err' }, 'Impossible de charger ce livre. Vérifie ta connexion.')); }
  }
  function paint() {
    if (turn) { text.style.setProperty('--turn-x', `${turn * 24}px`); text.classList.remove('turn'); void text.offsetWidth; text.classList.add('turn'); turn = 0; }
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
    turn = d;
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

  /* Choisir un livre puis un chapitre, en grille colorée. */
  function pickBook() {
    const body = h('div', { class: 'book-picker' });
    const books = (from, to, label) => h('section', { class: 'bp-testament' }, h('h3', null, label),
      h('div', { class: 'bp-grid' }, BOOKS.slice(from - 1, to).map((_, i) => { const n = from + i; return h('button', { type: 'button', class: `bp-book k-${CAT(n)}`, 'aria-current': String(n === b), onclick: () => chapters(n) }, bookName(n, version)); })));
    const legend = h('div', { class: 'bp-legend' }, Object.entries(CAT_LABEL).map(([k, l]) => h('span', { class: `k-${k}` }, l)));
    const close = openModal('Choisir un livre', body, { wide: true });
    body.replaceChildren(legend, books(1, 39, isEn(version) ? 'Old Testament' : 'Ancien Testament'), books(40, 66, isEn(version) ? 'New Testament' : 'Nouveau Testament'));
    async function chapters(n) {
      const book = await loadBook(version, n).catch(() => null); if (!book) return;
      body.replaceChildren(h('div', { class: 'row between' }, h('strong', null, bookName(n, version)), h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { close(); pickBook(); } }, icon('back'), 'Livres')),
        h('div', { class: 'ch-grid' }, book.map((_, i) => h('button', { type: 'button', class: 'ch-btn', 'aria-current': String(n === b && i + 1 === c), onclick: () => { close(); b = n; c = i + 1; load(); } }, String(i + 1)))));
    }
  }

  /* Confort de lecture : taille du texte et fond (clair, sépia, nuit). */
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* */ } };
  const applyPrefs = () => { text.style.setProperty('--bfs', `${prefs.size}rem`); page.className = `bible-page rt-${prefs.theme}`; tools.querySelectorAll('[data-rt]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.rt === prefs.theme))); };
  const tools = h('div', { class: 'reader-tools' },
    h('div', { class: 'rt-group', role: 'group', 'aria-label': 'Taille du texte' },
      h('button', { type: 'button', 'aria-label': 'Texte plus petit', onclick: () => { prefs.size = Math.max(.9, +(prefs.size - .08).toFixed(2)); applyPrefs(); savePrefs(); } }, 'A−'),
      h('button', { type: 'button', 'aria-label': 'Texte plus grand', onclick: () => { prefs.size = Math.min(1.8, +(prefs.size + .08).toFixed(2)); applyPrefs(); savePrefs(); } }, 'A+')),
    h('div', { class: 'rt-group', role: 'group', 'aria-label': 'Fond de lecture' },
      [['light', 'Clair'], ['sepia', 'Sépia'], ['night', 'Nuit']].map(([k, l]) => h('button', { type: 'button', dataset: { rt: k }, title: l, 'aria-label': `Fond ${l}`, onclick: () => { prefs.theme = k; applyPrefs(); savePrefs(); } }, h('span', { class: `rt-dot d-${k}` })))));

  // Glisser à gauche / à droite pour changer de chapitre (téléphone).
  let sx = null, sy = null;
  text.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  text.addEventListener('touchend', (e) => {
    if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) step(dx < 0 ? 1 : -1);
  });
  // Barre de progression de lecture.
  const onScroll = () => { if (!node.isConnected) { document.removeEventListener('scroll', onScroll, true); return; } const r = page.getBoundingClientRect(); const p = Math.min(100, Math.max(0, ((window.innerHeight - r.top) / (r.height + window.innerHeight * .2)) * 100)); progress.style.setProperty('--p', `${p.toFixed(1)}%`); };
  document.addEventListener('scroll', onScroll, { passive: true, capture: true });

  const [dv, dr] = dailyVerse();
  page.append(tools, bookLabel, title, h('div', { class: 'bible-ornament', 'aria-hidden': 'true' }, '✦'), text, h('div', { class: 'bible-nav' }, prev, next));
  const node = h('div', { class: 'stack lg bible' },
    h('section', { class: 'bible-hero' }, ...heroLights().slice(0, 3),
      h('h1', null, 'La Bible'), pageDesc('La Bible', 'Lis, surligne, médite. Touche un verset pour le garder ou en faire une méditation.', 'bh-sub'),
      h('div', { class: 'bh-daily' }, h('div', { class: 'bh-label' }, 'Parole du jour'), h('p', null, LANG === 'en' ? `“${dv}”` : `« ${dv} »`), h('cite', null, dr)),
      h('div', { class: 'bh-actions' }, h('button', { class: 'btn light sm', type: 'button', onclick: () => page.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, icon('book'), 'Continuer la lecture'),
        h('a', { class: 'btn sm', href: '#/meditations' }, icon('feather'), 'Mes méditations'))),
    h('div', { class: 'bible-tools' },
      h('div', { class: 'search-box' }, icon('search'), q, h('button', { class: 'btn sm primary', type: 'button', onclick: search }, 'Chercher')),
      h('div', { class: 'bible-nav-pill' }, navBook, navVer)),
    results,
    progress, page,
    bar,
    credit);
  applyPrefs();
  await load();
  return node;
}
