import { h, icon, openModal, toast, norm } from './util.js';
import { LANG } from './i18n.js';

/* Bible intégrée : Louis Segond 1910 (français) et King James (anglais), toutes deux du domaine public.
   Un fichier par livre dans data/bible/<version>/<numéro>.json : [[verset1, verset2…], …chapitres]. */
export const VERSIONS = { lsg: 'Louis Segond 1910', darby: 'Darby 1885', martin: 'David Martin 1744', kjv: 'King James (English)' };
export const SHORT = { lsg: 'Segond (FR)', darby: 'Darby (FR)', martin: 'Martin (FR)', kjv: 'KJV (EN)' };
/** Langue de chaque version ; les noms de livres et les titres suivent cette langue. */
export const isEn = (version) => version === 'kjv';
const TAG = { kjv: ' (KJV)', darby: ' (Darby)', martin: ' (Martin)' };
export const BOOKS = [
  ['Genèse', 'Gn', 'Genesis'], ['Exode', 'Ex', 'Exodus'], ['Lévitique', 'Lv', 'Leviticus'], ['Nombres', 'Nb', 'Numbers'], ['Deutéronome', 'Dt', 'Deuteronomy'],
  ['Josué', 'Jos', 'Joshua'], ['Juges', 'Jg', 'Judges'], ['Ruth', 'Rt', 'Ruth'], ['1 Samuel', '1S', '1 Samuel'], ['2 Samuel', '2S', '2 Samuel'],
  ['1 Rois', '1R', '1 Kings'], ['2 Rois', '2R', '2 Kings'], ['1 Chroniques', '1Ch', '1 Chronicles'], ['2 Chroniques', '2Ch', '2 Chronicles'], ['Esdras', 'Esd', 'Ezra'],
  ['Néhémie', 'Né', 'Nehemiah'], ['Esther', 'Est', 'Esther'], ['Job', 'Jb', 'Job'], ['Psaumes', 'Ps', 'Psalms'], ['Proverbes', 'Pr', 'Proverbs'],
  ['Ecclésiaste', 'Ec', 'Ecclesiastes'], ['Cantique des cantiques', 'Ct', 'Song of Solomon'], ['Ésaïe', 'És', 'Isaiah'], ['Jérémie', 'Jr', 'Jeremiah'], ['Lamentations', 'Lm', 'Lamentations'],
  ['Ézéchiel', 'Éz', 'Ezekiel'], ['Daniel', 'Dn', 'Daniel'], ['Osée', 'Os', 'Hosea'], ['Joël', 'Jl', 'Joel'], ['Amos', 'Am', 'Amos'],
  ['Abdias', 'Ab', 'Obadiah'], ['Jonas', 'Jon', 'Jonah'], ['Michée', 'Mi', 'Micah'], ['Nahum', 'Na', 'Nahum'], ['Habakuk', 'Ha', 'Habakkuk'],
  ['Sophonie', 'So', 'Zephaniah'], ['Aggée', 'Ag', 'Haggai'], ['Zacharie', 'Za', 'Zechariah'], ['Malachie', 'Ml', 'Malachi'],
  ['Matthieu', 'Mt', 'Matthew'], ['Marc', 'Mc', 'Mark'], ['Luc', 'Lc', 'Luke'], ['Jean', 'Jn', 'John'], ['Actes', 'Ac', 'Acts'],
  ['Romains', 'Rm', 'Romans'], ['1 Corinthiens', '1Co', '1 Corinthians'], ['2 Corinthiens', '2Co', '2 Corinthians'], ['Galates', 'Ga', 'Galatians'], ['Éphésiens', 'Ép', 'Ephesians'],
  ['Philippiens', 'Ph', 'Philippians'], ['Colossiens', 'Col', 'Colossians'], ['1 Thessaloniciens', '1Th', '1 Thessalonians'], ['2 Thessaloniciens', '2Th', '2 Thessalonians'], ['1 Timothée', '1Tm', '1 Timothy'],
  ['2 Timothée', '2Tm', '2 Timothy'], ['Tite', 'Tt', 'Titus'], ['Philémon', 'Phm', 'Philemon'], ['Hébreux', 'Hé', 'Hebrews'], ['Jacques', 'Jc', 'James'],
  ['1 Pierre', '1P', '1 Peter'], ['2 Pierre', '2P', '2 Peter'], ['1 Jean', '1Jn', '1 John'], ['2 Jean', '2Jn', '2 John'], ['3 Jean', '3Jn', '3 John'],
  ['Jude', 'Jude', 'Jude'], ['Apocalypse', 'Ap', 'Revelation'],
];
export const bookName = (b, version = 'lsg') => (BOOKS[b - 1] || [])[isEn(version) ? 2 : 0] || '';

const cache = new Map();
export function loadBook(version, b) {
  const k = `${version}/${b}`;
  if (!cache.has(k)) cache.set(k, fetch(`data/bible/${version}/${b}.json`).then((r) => { if (!r.ok) throw new Error('Livre introuvable'); return r.json(); }).catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k);
}

/** « Jean 3:16-18 » à partir d'une sélection de versets (numéros triés). */
export function refLabel(version, b, c, verses) {
  const vs = [...verses].sort((x, y) => x - y);
  const parts = []; let start = vs[0], prev = vs[0];
  for (const v of vs.slice(1).concat([null])) {
    if (v === prev + 1) { prev = v; continue; }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`); start = prev = v;
  }
  return `${bookName(b, version)} ${c}:${parts.join(',')}${TAG[version] || ''}`;
}

/** Retrouve un livre à partir d'un texte saisi (« jn », « jean », « 1 co »…). */
export function findBook(q) {
  const n = norm(q).replace(/\s+/g, '');
  if (!n) return 0;
  let i = BOOKS.findIndex(([fr, ab, en]) => [fr, ab, en].some((x) => norm(x).replace(/\s+/g, '') === n));
  if (i < 0) i = BOOKS.findIndex(([fr, , en]) => norm(fr).replace(/\s+/g, '').startsWith(n) || norm(en).replace(/\s+/g, '').startsWith(n));
  return i + 1;
}
/** Analyse « Jean 3:16 », « Ps 23 », « 1 Co 13:4-7 ». */
export function parseRef(q) {
  const m = String(q).trim().match(/^(.+?)\s*(\d+)(?:[:.,]\s*(\d+)(?:\s*-\s*(\d+))?)?$/);
  if (!m) { const b = findBook(q); return b ? { b, c: 1 } : null; }
  const b = findBook(m[1]); if (!b) return null;
  return { b, c: +m[2], v1: m[3] ? +m[3] : null, v2: m[4] ? +m[4] : (m[3] ? +m[3] : null) };
}

/** Recherche plein texte dans une version (charge les livres à la demande). */
export async function searchBible(version, q, { limit = 80, onProgress } = {}) {
  const n = norm(q).trim(); if (n.length < 3) return [];
  const out = [];
  for (let b = 1; b <= 66 && out.length < limit; b++) {
    const book = await loadBook(version, b); onProgress && onProgress(b);
    book.forEach((ch, ci) => ch.forEach((t, vi) => { if (out.length < limit && norm(t).includes(n)) out.push({ b, c: ci + 1, v: vi + 1, t }); }));
  }
  return out;
}

/* ------------------------- sélecteur de versets (pour les éditeurs) ------------------------- */
let lastPick = { version: LANG === 'en' ? 'kjv' : 'lsg', b: 43, c: 3 };
export function bibleVersePicker(done) {
  let { version, b, c } = lastPick; const sel = new Set();
  const q = h('input', { type: 'search', id: 'bp-q', placeholder: 'Aller à… ex. Jean 3:16 ou Psaume 23', autocomplete: 'off' });
  const verSel = h('select', { 'aria-label': 'Version' }, Object.entries(SHORT).map(([k, l]) => h('option', { value: k, selected: k === version }, l)));
  const bookSel = h('select', { 'aria-label': 'Livre' }, BOOKS.map(([fr], i) => h('option', { value: i + 1 }, fr)));
  const chSel = h('select', { 'aria-label': 'Chapitre' });
  const list = h('div', { class: 'bp-list' });
  const go = h('button', { class: 'btn primary', type: 'button', disabled: true }, icon('plus'), 'Insérer');
  const info = h('span', { class: 'muted small grow' }, 'Touche les versets à insérer.');
  let verses = [];
  const paintSel = () => { go.disabled = !sel.size; info.textContent = sel.size ? refLabel(version, b, c, sel) : 'Touche les versets à insérer.'; list.querySelectorAll('.bv').forEach((e) => e.classList.toggle('on', sel.has(+e.dataset.v))); };
  async function load(focusV1, focusV2) {
    bookSel.value = String(b);
    try {
      const book = await loadBook(version, b);
      if (c > book.length) c = book.length;
      chSel.replaceChildren(...book.map((_, i) => h('option', { value: i + 1, selected: i + 1 === c }, String(i + 1))));
      verses = book[c - 1] || []; sel.clear();
      if (focusV1) for (let v = focusV1; v <= (focusV2 || focusV1); v++) if (verses[v - 1]) sel.add(v);
      list.replaceChildren(...verses.map((t, i) => h('button', { type: 'button', class: 'bv', dataset: { v: i + 1 }, onclick: () => { sel.has(i + 1) ? sel.delete(i + 1) : sel.add(i + 1); paintSel(); } }, h('sup', null, i + 1), ' ', t)));
      paintSel();
      const f = focusV1 && list.querySelector(`[data-v="${focusV1}"]`); if (f) f.scrollIntoView({ block: 'center' }); else list.scrollTop = 0;
    } catch (e) { list.replaceChildren(h('p', { class: 'err' }, e.message)); }
  }
  verSel.onchange = () => { version = verSel.value; load(); };
  bookSel.onchange = () => { b = +bookSel.value; c = 1; load(); };
  chSel.onchange = () => { c = +chSel.value; load(); };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const r = parseRef(q.value); if (!r) { toast('Référence non reconnue', true); return; } b = r.b; c = r.c; load(r.v1, r.v2); } });
  go.onclick = () => {
    const vs = [...sel].sort((x, y) => x - y);
    const text = vs.map((v) => (vs.length > 1 ? `${v} ` : '') + verses[v - 1]).join(' ');
    lastPick = { version, b, c };
    done({ text, ref: refLabel(version, b, c, sel) }); close();
  };
  const close = openModal('Ajouter un verset de la Bible', h('div', { class: 'stack bp' },
    q, h('div', { class: 'bp-sel' }, verSel, bookSel, chSel), list, h('div', { class: 'row bp-foot' }, info, go)), { wide: true });
  load();
}
