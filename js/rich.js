import { h, icon } from './util.js';

/*
 * Texte mis en forme (méditations, notifications, enseignements).
 * Stocké en HTML très limité : seules quelques balises et classes connues sont gardées.
 * Aucun style en ligne (interdit par la politique de sécurité du site) : les couleurs sont des classes.
 */
export const TEXT_COLORS = [['c-red', 'Rouge'], ['c-blue', 'Bleu'], ['c-green', 'Vert'], ['c-violet', 'Violet'], ['c-gold', 'Or']];
export const HIGHLIGHTS = [['hl-yellow', 'Jaune'], ['hl-green', 'Vert'], ['hl-blue', 'Bleu'], ['hl-pink', 'Rose'], ['hl-orange', 'Orange']];
const OK_CLASSES = new Set([...TEXT_COLORS, ...HIGHLIGHTS].map(([c]) => c).concat(['verse', 'verse-ref', 'big', 'center']));
const OK_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'SPAN', 'DIV', 'A', 'MARK', 'FONT']);
const MAP = { STRONG: 'b', EM: 'i', DIV: 'p', FONT: 'span', MARK: 'span' };

function clean(node, out) {
  for (const n of [...node.childNodes]) {
    if (n.nodeType === 3) { out.append(document.createTextNode(n.nodeValue)); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (!OK_TAGS.has(tag)) { clean(n, out); continue; }
    let el;
    if (tag === 'A') {
      const href = n.getAttribute('href') || '';
      if (!/^https:\/\//i.test(href)) { clean(n, out); continue; }
      el = h('a', { href, target: '_blank', rel: 'noopener noreferrer' });
    } else el = document.createElement(MAP[tag] || tag.toLowerCase());
    const cls = (n.getAttribute('class') || '').split(/\s+/).filter((c) => OK_CLASSES.has(c));
    if (cls.length) el.className = cls.join(' ');
    clean(n, el);
    if (el.tagName === 'SPAN' && !el.className) { while (el.firstChild) out.append(el.firstChild); continue; }
    out.append(el);
  }
  return out;
}
/** HTML venant de la base -> noeuds sûrs. */
export function renderRich(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  return clean(doc.body.firstChild, h('div', { class: 'rich' }));
}
/** HTML saisi -> HTML propre à enregistrer. */
export const sanitizeRich = (html) => renderRich(html).innerHTML.replace(/(<p><br><\/p>)+$/g, '').trim();
export const richToText = (html) => {
  const n = renderRich(html);
  n.querySelectorAll('p,li,blockquote,h3,h4,div,br,.verse-ref').forEach((e) => e.before(' '));
  return n.textContent.replace(/\s+/g, ' ').trim();
};

/* Entoure la sélection d'un <span class="…"> (couleur, surligneur). */
function wrapSelection(area, cls, group) {
  const sel = getSelection(); if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0); if (r.collapsed || !area.contains(r.commonAncestorContainer)) return;
  const frag = r.extractContents();
  frag.querySelectorAll('span').forEach((s) => { group.forEach(([c]) => s.classList.remove(c)); if (!s.className) s.replaceWith(...s.childNodes); });
  const span = document.createElement('span'); if (cls) span.className = cls; span.append(frag);
  r.insertNode(cls ? span : frag.childNodes.length ? frag : span);
  if (!cls) span.replaceWith(...span.childNodes);
  sel.removeAllRanges(); const nr = document.createRange(); nr.selectNodeContents(cls ? span : area); nr.collapse(false); sel.addRange(nr);
}

/** Éditeur simple : gras, italique, souligné, titres, listes, citation, couleurs, surligneur, verset. */
export function richEditor(initial = '', { placeholder = 'Écris ici…', onVerse } = {}) {
  const area = h('div', { class: 'rich rich-edit', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'data-ph': placeholder });
  area.append(...renderRich(initial).childNodes);
  let saved = null;
  const keep = () => { const s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const restore = () => { area.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
  ['keyup', 'mouseup', 'touchend', 'input'].forEach((ev) => area.addEventListener(ev, keep));
  area.addEventListener('paste', (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); });
  const cmd = (c, v) => { restore(); document.execCommand(c, false, v); keep(); };
  const btn = (label, ic, fn, extra = '') => h('button', { type: 'button', class: 'rt-btn ' + extra, title: label, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: fn }, ic);
  const pop = (items, group, title, kind) => {
    const p = h('div', { class: 'rt-pop', hidden: true }, items.map(([c, l]) => h('button', { type: 'button', class: 'rt-swatch ' + c, title: l, 'aria-label': l, onmousedown: (e) => e.preventDefault(), onclick: () => { restore(); wrapSelection(area, c, group); p.hidden = true; keep(); } }, kind === 'hl' ? 'ab' : 'A')),
      h('button', { type: 'button', class: 'rt-swatch none', title: 'Enlever', onmousedown: (e) => e.preventDefault(), onclick: () => { restore(); wrapSelection(area, '', group); p.hidden = true; } }, '✕'));
    const b = btn(title, h('span', { class: 'rt-ico ' + kind }, kind === 'hl' ? '✎' : 'A'), () => { document.querySelectorAll('.rt-pop').forEach((x) => x !== p && (x.hidden = true)); p.hidden = !p.hidden; });
    return h('span', { class: 'rt-group' }, b, p);
  };
  const bar = h('div', { class: 'rt-bar' },
    btn('Gras', h('b', null, 'G'), () => cmd('bold')), btn('Italique', h('i', null, 'I'), () => cmd('italic')), btn('Souligné', h('u', null, 'S'), () => cmd('underline')),
    h('span', { class: 'rt-sep' }),
    btn('Titre', h('span', { class: 'rt-t' }, 'T'), () => cmd('formatBlock', 'H3')), btn('Paragraphe', h('span', { class: 'rt-t sm' }, '¶'), () => cmd('formatBlock', 'P')),
    btn('Liste', icon('table'), () => cmd('insertUnorderedList')), btn('Citation', h('span', { class: 'rt-t' }, '❝'), () => cmd('formatBlock', 'BLOCKQUOTE')),
    h('span', { class: 'rt-sep' }),
    pop(TEXT_COLORS, TEXT_COLORS, 'Couleur du texte', 'tc'), pop(HIGHLIGHTS, HIGHLIGHTS, 'Surligner', 'hl'),
    onVerse ? btn('Ajouter un verset de la Bible', h('span', { class: 'rt-verse' }, icon('book'), 'Verset'), () => { keep(); onVerse((v) => insertVerse(v)); }, 'wide') : null);
  function insertVerse({ text, ref }) {
    restore();
    const q = h('blockquote', { class: 'verse' }, text, h('br'), h('span', { class: 'verse-ref' }, ref));
    const s = getSelection();
    if (s.rangeCount && area.contains(s.anchorNode)) { const r = s.getRangeAt(0); r.collapse(false); r.insertNode(q); } else area.append(q);
    q.after(h('p', null, h('br'))); keep();
  }
  return { node: h('div', { class: 'rt' }, bar, area), get value() { return sanitizeRich(area.innerHTML); }, area, insertVerse };
}
