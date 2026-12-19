/* Albums de photos et vidéos dans les discussions (façon WhatsApp) et visionneuse plein écran avec légendes. */
import { h, icon } from './util.js';
import * as api from './api.js';
import { kindOf, mediaView, niceName } from './attach.js';

const visual = (a) => a && a.path && !a.expired && ['image', 'video'].includes(kindOf(a.mime, a.name));
const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Pièces jointes d'un message : 2 photos/vidéos ou plus forment un album ; le reste s'affiche comme avant. */
export function chatAttachments(list, bucket, opts = {}) {
  if (!list || !list.length) return null;
  const media = list.filter(visual), rest = list.filter((a) => !visual(a));
  const out = h('div', { class: 'att-list' });
  if (media.length >= 2) out.append(albumGrid(media, bucket, opts));
  else if (media.length === 1) {
    const a = media[0];
    const v = mediaView(bucket, a, opts);
    // un toucher sur la photo l'ouvre dans la visionneuse (avec sa légende)
    if (kindOf(a.mime, a.name) === 'image') { const fr = v.querySelector('.media-frame'); if (fr) fr.addEventListener('click', (e) => { e.preventDefault(); openViewer([a], 0, bucket, opts); }); }
    out.append(v);
    if (a.caption) out.append(h('p', { class: 'att-cap' }, a.caption));
  }
  rest.forEach((a) => { out.append(mediaView(bucket, a, opts)); if (a.caption) out.append(h('p', { class: 'att-cap' }, a.caption)); });
  return out;
}

function albumGrid(media, bucket, opts) {
  const shown = media.slice(0, 4), more = media.length - 4;
  const grid = h('div', { class: 'album n' + Math.min(media.length, 4), role: 'group', 'aria-label': `Album de ${media.length} photos et vidéos` });
  shown.forEach((a, i) => {
    const k = kindOf(a.mime, a.name);
    const tile = h('button', { type: 'button', class: 'al-tile', 'aria-label': `${k === 'video' ? 'Vidéo' : 'Photo'} ${i + 1} sur ${media.length}`, onclick: () => openViewer(media, i, bucket, opts) });
    api.fileUrl(bucket, a.path).then((u) => {
      if (k === 'image') tile.prepend(h('img', { src: u, alt: '', loading: 'lazy' }));
      else tile.prepend(h('video', { src: u + '#t=0.1', muted: true, playsinline: true, preload: 'metadata', tabindex: '-1' }));
    }).catch(() => {});
    if (k === 'video') tile.append(h('span', { class: 'al-v' }, icon('play'), a.dur ? clock(a.dur) : ''));
    if (a.caption) tile.append(h('span', { class: 'al-capdot', 'aria-hidden': 'true' }));
    if (i === 3 && more > 0) tile.append(h('span', { class: 'al-more' }, `+${more}`));
    grid.append(tile);
  });
  return grid;
}

/** Visionneuse plein écran : glisser à gauche/droite pour passer d'un fichier à l'autre. */
export function openViewer(media, start = 0, bucket = 'chat', opts = {}) {
  let i = start;
  const stage = h('div', { class: 'lb-stage' });
  const cap = h('p', { class: 'lb-cap' });
  const count = h('span', { class: 'lb-count' });
  const dl = h('a', { class: 'lb-btn', 'aria-label': 'Télécharger', title: 'Télécharger', rel: 'noopener' }, icon('download'));
  const prev = h('button', { type: 'button', class: 'lb-nav prev', 'aria-label': 'Précédent', onclick: () => go(-1) }, icon('back'));
  const next = h('button', { type: 'button', class: 'lb-nav next', 'aria-label': 'Suivant', onclick: () => go(1) }, icon('chevron'));
  const root = h('div', { class: 'lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Visionneuse' },
    h('div', { class: 'lb-top' }, h('button', { type: 'button', class: 'lb-btn', 'aria-label': 'Fermer', onclick: () => close() }, icon('x')), count, opts.download === false ? h('span') : dl),
    stage, prev, next, cap);
  const close = () => { root.remove(); document.removeEventListener('keydown', onKey); document.body.classList.remove('med-open'); };
  const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
  function go(d) { const n = i + d; if (n < 0 || n >= media.length) return; i = n; paint(); }
  function paint() {
    const a = media[i], k = kindOf(a.mime, a.name);
    stage.querySelectorAll('video').forEach((v) => v.pause());
    const el = k === 'video' ? h('video', { controls: true, playsinline: true, preload: 'metadata', class: 'lb-media' }) : h('img', { alt: niceName(a.name) || 'Photo', class: 'lb-media' });
    stage.replaceChildren(el);
    api.fileUrl(bucket, a.path).then((u) => { el.src = k === 'video' ? u + '#t=0.1' : u; }).catch(() => {});
    api.fileUrl(bucket, a.path, { download: a.name || true }).then((u) => { dl.href = u; }).catch(() => {});
    cap.textContent = a.caption || ''; cap.hidden = !a.caption;
    count.textContent = media.length > 1 ? `${i + 1} / ${media.length}` : '';
    prev.hidden = i === 0; next.hidden = i === media.length - 1;
  }
  let sx = null, sy = null;
  stage.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.classList.add('med-open');
  document.body.append(root);
  paint();
}
