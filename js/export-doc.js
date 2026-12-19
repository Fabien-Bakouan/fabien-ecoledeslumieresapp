import { renderRich } from './rich.js';
import { slug, toast } from './util.js';

/* Export d'un texte mis en forme (méditation, enseignement…) en Word ou en PDF, couleurs comprises. */
const CSS = `body{font-family:Georgia,'Times New Roman',serif;font-size:12pt;line-height:1.55;color:#222}
h1{font-family:Arial,sans-serif;font-size:20pt;color:#2e4a93;margin:0 0 4pt}
.sub{font-family:Arial,sans-serif;color:#777;font-size:9.5pt;margin:0 0 14pt}
h2,h3{font-family:Arial,sans-serif;color:#2e4a93}
blockquote{margin:10pt 0;padding:6pt 12pt;border-left:3pt solid #e3a33a;background:#fdf6e8;font-style:italic}
.verse-ref{font-style:normal;font-weight:bold;color:#9a650c;font-size:10pt}
.c-red{color:#c8322a}.c-blue{color:#2e5fc0}.c-green{color:#1d8a52}.c-violet{color:#6d4fc0}.c-gold{color:#b07a12}
.hl-yellow{background:#fff3a3}.hl-green{background:#c9f2d6}.hl-blue{background:#cfe3ff}.hl-pink{background:#ffd3e2}.hl-orange{background:#ffdcb8}
.foot{margin-top:24pt;font-family:Arial,sans-serif;font-size:8.5pt;color:#999}`;

function docHtml({ title, sub, html }) {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${renderRich(html).innerHTML}
<p class="foot">École des Lumières</p></body></html>`;
}
function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
export function exportWord(doc) {
  save(new Blob(['\ufeff', docHtml(doc)], { type: 'application/msword' }), `${slug(doc.title || 'document')}.doc`);
}

let pdfLib;
const loadPdf = () => pdfLib || (pdfLib = new Promise((ok, ko) => {
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
  s.onload = () => ok(window.html2pdf); s.onerror = () => { pdfLib = null; ko(new Error('Impossible de préparer le PDF. Vérifie ta connexion.')); }; document.head.append(s);
}));
export async function exportPdf(doc) {
  try {
    toast('Préparation du PDF…');
    const html2pdf = await loadPdf();
    const frame = document.createElement('div'); frame.className = 'pdf-sheet';
    const d = new DOMParser().parseFromString(docHtml(doc), 'text/html');
    frame.append(...d.body.childNodes);
    const holder = document.createElement('div'); holder.className = 'pdf-holder'; holder.append(frame); document.body.append(holder);
    await html2pdf().set({ margin: [14, 14, 16, 14], filename: `${slug(doc.title || 'document')}.pdf`, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4' }, pagebreak: { mode: ['css', 'legacy'] } }).from(frame).save();
    holder.remove();
  } catch (e) { toast(e.message || 'PDF impossible', true); }
}
