import { LOGO_SMALL } from './config.js';
/* Verset en image : dessine une carte carrée (1080 × 1080) à afficher et à enregistrer en PNG. */
import { h, icon, openModal, toast } from './util.js';
import { LANG } from './i18n.js';

const SIZE = 1080;
let logoP = null;
const loadLogo = () => (logoP ||= new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = LOGO_SMALL; }));

function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

async function draw(text, ref, label, W = SIZE, H = SIZE) {
  try { await Promise.all([document.fonts.load('italic 48px Nunito'), document.fonts.load('800 40px Nunito'), document.fonts.load('600 40px Cinzel')]); } catch { /* polices système */ }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#24306b'); g.addColorStop(0.55, '#5a3f9e'); g.addColorStop(1, '#b4507a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const sun = x.createRadialGradient(W * 0.85, H * 0.12, 10, W * 0.85, H * 0.12, Math.max(W, H) * 0.5);
  sun.addColorStop(0, 'rgba(255,226,150,.75)'); sun.addColorStop(1, 'rgba(255,226,150,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, H);

  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillStyle = '#ffe3a6'; x.font = '800 34px Nunito, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '6px';
  x.fillText(label.toUpperCase(), W / 2, H > W ? 260 : 150);
  if ('letterSpacing' in x) x.letterSpacing = '0px';

  const quoted = LANG === 'en' ? `“${text}”` : `« ${text} »`;
  let fs = H > W ? 80 : 64, lines;
  for (; fs >= 30; fs -= 2) { x.font = `italic ${fs}px Nunito, Georgia, serif`; lines = wrap(x, quoted, W - 200); if (lines.length * fs * 1.4 <= (H > W ? 1000 : 560)) break; }
  const lh = fs * 1.4, top = H / 2 - (lines.length * lh) / 2 + fs * 0.8;
  x.fillStyle = '#ffffff';
  lines.forEach((l, i) => x.fillText(l, W / 2, top + i * lh));
  x.fillStyle = '#ffe3a6'; x.font = '800 44px Nunito, sans-serif';
  x.fillText(ref, W / 2, top + lines.length * lh + 40);

  const logo = await loadLogo();
  x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '600 34px Cinzel, serif';
  const name = 'École des Lumières', tw = x.measureText(name).width, lw = logo ? 64 : 0, gap = logo ? 18 : 0;
  const sx = W / 2 - (tw + lw + gap) / 2, fy = H - (H > W ? 200 : 120);
  if (logo) { x.save(); x.beginPath(); x.arc(sx + 32, fy, 32, 0, Math.PI * 2); x.clip(); x.drawImage(logo, sx, fy - 32, 64, 64); x.restore(); }
  x.textAlign = 'left'; x.fillText(name, sx + lw + gap, fy + 12);
  return c;
}

const slug = (s) => String(s || 'verset').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/** Ouvre le verset en image. download = false : l'image s'affiche mais ne se télécharge pas. */
export async function openVerseImage({ text, ref, label = 'Verset de la semaine', download = true }) {
  const img = h('img', { class: 'verse-img', alt: `${text} ${ref}` });
  const foot = h('div', { class: 'row center verse-img-foot' });
  openModal(label, h('div', { class: 'verse-img-wrap' }, img, foot), { full: true });
  const tall = window.innerHeight > window.innerWidth * 1.2;
  const canvas = await draw(text, ref, label, SIZE, tall ? 1920 : SIZE);
  if (tall) img.classList.add('tall');
  img.src = canvas.toDataURL('image/png');
  if (!download) { img.addEventListener('contextmenu', (e) => e.preventDefault()); foot.append(h('span', { class: 'muted small' }, icon('lock'), ' Téléchargement désactivé')); return; }
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  const file = new File([blob], `${slug(ref)}.png`, { type: 'image/png' });
  const save = () => { const a = h('a', { href: URL.createObjectURL(blob), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  foot.append(h('button', { class: 'btn primary', type: 'button', onclick: save }, icon('download'), 'Télécharger l\'image'));
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    foot.append(h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ files: [file] }).catch((e) => { if (e && e.name !== 'AbortError') toast('Partage impossible', true); }) }, icon('send'), 'Partager / enregistrer dans Photos'));
  }
}
