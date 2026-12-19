import { shrinkImage } from './image.js';
import { h, icon, toast, fmtBytes, slug, confirmBox } from './util.js';
import * as api from './api.js';

// Nom lisible : décode les %20, %CC%81… que certains téléphones laissent dans le nom.
export const niceName = (n) => { let s = String(n || ''); try { if (/%[0-9a-f]{2}/i.test(s)) s = decodeURIComponent(s); } catch {} return s.normalize('NFC'); };

export const MAX_FILES = 3, MAX_BYTES = 50 * 1024 * 1024;
let n = 0, playing = null;

export const kindOf = (mime = '', name = '') => {
  const m = String(mime || '');
  if (/^image\//.test(m)) return 'image';
  if (/^video\//.test(m)) return 'video';
  if (/^audio\//.test(m)) return 'audio';
  if (/pdf/.test(m) || /\.pdf$/i.test(name)) return 'pdf';
  return 'file';
};
const KIND_LABEL = { image: 'Photo', video: 'Vidéo', audio: 'Note vocale', pdf: 'Document PDF', file: 'Document' };
const KIND_ICON = { image: 'image', video: 'video', audio: 'mic', pdf: 'book', file: 'file' };
export const kindLabel = (k) => KIND_LABEL[k] || 'Pièce jointe';
export const kindIcon = (k) => KIND_ICON[k] || 'paperclip';
const fmtClock = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Sélecteur de pièces jointes (images, vidéos, documents) : 3 fichiers de 50 Mo maximum. */
export function attachPicker({ big = false } = {}) {
  const id = `att${++n}`, files = [];
  const list = h('div', { class: 'att-chips' });
  const paint = () => list.replaceChildren(...files.map((f, i) => h('span', { class: 'att-chip' }, icon(kindIcon(kindOf(f.type, f.name))),
    h('span', { class: 'grow ell' }, f.name.startsWith('note-vocale') ? `Note vocale${f.dur ? ' · ' + fmtClock(f.dur) : ''}` : niceName(f.name)), h('span', { class: 'muted' }, fmtBytes(f.size)),
    h('button', { type: 'button', class: 'icon-btn xs', 'aria-label': `Retirer ${niceName(f.name)}`, onclick: () => { files.splice(i, 1); paint(); } }, icon('x')))));
  const add = (f) => {
    if (files.length >= MAX_FILES) { toast(`${MAX_FILES} fichiers au maximum par message.`, true); return false; }
    if (f.size > MAX_BYTES) { toast(`« ${f.name} » dépasse 50 Mo. Mets la vidéo sur YouTube (en « non répertorié ») et partage le lien.`, true); return true; }
    if (/^video\//.test(f.type || '') && f.size > 20 * 1024 * 1024) toast('Vidéo lourde : pour économiser l\'espace, tu peux aussi la mettre sur YouTube (en « non répertorié ») et partager le lien.');
    files.push(f); paint(); return true;
  };
  const input = h('input', { type: 'file', multiple: true, class: 'sr', id, onchange: () => { for (const f of input.files) if (!add(f)) break; input.value = ''; } });
  const trigger = big
    ? h('label', { class: 'dropzone', for: id }, h('span', { class: 'dz-ico' }, icon('paperclip')), h('span', null, h('strong', null, 'Ajouter une photo, une vidéo ou un document'), h('span', { class: 'muted small' }, 'Touche ici pour choisir · 3 fichiers, 50 Mo chacun')))
    : h('label', { class: 'btn sm ghost', for: id }, icon('paperclip'), 'Joindre un fichier');
  return { node: h('div', { class: 'stack sm' }, trigger, input, list), list, files: () => files.slice(), clear: () => { files.length = 0; paint(); }, add };
}

/** Envoie les fichiers dans le stockage « chat » et renvoie la liste à enregistrer avec le message. */
export async function uploadAll(prefix, files) {
  const out = [];
  for (const f0 of files) {
    const f = await shrinkImage(f0);
    const path = `${prefix}${crypto.randomUUID()}-${slug(f.name)}`;
    await api.uploadTo('chat', path, f);
    out.push({ path, name: niceName(f.name), mime: (f.type || '').split(';')[0], size: f.size, ...(f.dur ? { dur: f.dur } : {}) });
  }
  return out;
}

/** Fichiers publiés par l'administration (annonces, notifications…) dans le stockage « content ». */
export async function uploadContent(prefix, files) {
  const out = [];
  for (const f0 of files) {
    const f = await shrinkImage(f0);
    const path = `${prefix}/${crypto.randomUUID()}-${slug(f.name)}`;
    await api.uploadTo('content', path, f);
    out.push({ path, name: niceName(f.name), mime: (f.type || '').split(';')[0], size: f.size, ...(f.dur ? { dur: f.dur } : {}) });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Lecteur de note vocale, façon WhatsApp.                              */
/* ------------------------------------------------------------------ */
export function voicePlayer(bucket, a, opts = {}) {
  let told = false;
  const audio = new Audio(); audio.preload = 'metadata';
  const btn = h('button', { type: 'button', class: 'vp-btn', 'aria-label': 'Écouter la note vocale', disabled: true }, icon('play'));
  const bar = h('input', { type: 'range', class: 'vp-bar', min: 0, max: 1000, value: 0, 'aria-label': 'Position dans la note vocale', disabled: true });
  const time = h('span', { class: 'vp-time' }, a.dur ? fmtClock(a.dur) : '0:00');
  const node = h('div', { class: 'vp' }, btn, h('div', { class: 'vp-mid' }, bar, time));
  const dur = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (a.dur || 0));
  const paint = () => {
    const d = dur(); bar.value = d ? Math.round((audio.currentTime / d) * 1000) : 0;
    bar.style.setProperty('--p', `${bar.value / 10}%`);
    time.textContent = audio.paused && !audio.currentTime ? fmtClock(d) : fmtClock(audio.currentTime);
    btn.replaceChildren(icon(audio.paused ? 'play' : 'pause'));
    btn.setAttribute('aria-label', audio.paused ? 'Écouter la note vocale' : 'Mettre en pause');
  };
  const fail = (url) => node.replaceChildren(h('div', { class: 'vp-fail' }, icon('mic'),
    h('span', { class: 'grow' }, 'Ancienne note vocale : ton téléphone ne sait pas la lire ici.'),
    url ? h('a', { class: 'btn xs', href: url, target: '_blank', rel: 'noopener' }, icon('download'), 'Ouvrir') : null));
  const ext = (a.mime || '').includes('webm') || /\.webm$/i.test(a.name || '');
  api.fileUrl(bucket, a.path).then((u) => {
    if (ext && !audio.canPlayType('audio/webm')) { fail(u); return; }
    audio.src = u; btn.disabled = false; bar.disabled = false;
  }).catch(() => fail(null));
  btn.addEventListener('click', async () => {
    if (audio.paused) {
      if (playing && playing !== audio) playing.pause();
      playing = audio;
      try { await audio.play(); if (!told && opts.onPlay) { told = true; opts.onPlay(); } } catch (e) { toast('Lecture impossible. Vérifie le volume ou réessaie.', true); }
    } else audio.pause();
  });
  bar.addEventListener('input', () => { const d = dur(); if (d) audio.currentTime = (bar.value / 1000) * d; paint(); });
  ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange'].forEach((ev) => audio.addEventListener(ev, paint));
  audio.addEventListener('ended', () => { audio.currentTime = 0; paint(); });
  audio.addEventListener('error', () => { if (audio.src) fail(audio.src); });
  return node;
}

/* ------------------------------------------------------------------ */
/* Affichage d'un fichier : photo, vidéo, vocal ou document.            */
/* Les liens sont de vrais liens (pas window.open) : ils marchent aussi  */
/* sur iPhone.                                                          */
/* ------------------------------------------------------------------ */
export function mediaView(bucket, a, opts = {}) {
  const { large = false, download = true } = opts;
  const k = kindOf(a.mime, a.name);
  // Fichier effacé par l'administration pour libérer de l'espace : le message reste, le fichier non.
  if (a.expired || !a.path) return h('div', { class: 'file-card expired' }, h('span', { class: 'file-ico ' + k }, icon(kindIcon(k))),
    h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Fichier expiré'), h('div', { class: 'muted small' }, [kindLabel(k), 'effacé pour libérer de l\'espace'].join(' · '))));
  if (k === 'audio') return voicePlayer(bucket, a, { onPlay: opts.onPlay });
  const openA = h('a', { class: 'btn xs ghost', target: '_blank', rel: 'noopener noreferrer', 'aria-disabled': 'true' }, icon('external'), 'Ouvrir');
  const dlA = h('a', { class: 'btn xs ghost', rel: 'noopener', 'aria-disabled': 'true' }, icon('download'), 'Télécharger');
  const actions = download ? h('div', { class: 'media-actions' }, openA, dlA) : h('div', { class: 'media-actions' }, h('span', { class: 'muted small no-dl' }, icon('lock'), 'Téléchargement désactivé'));
  let box;
  if (k === 'image') {
    const img = h('img', { alt: a.name || 'Photo', loading: 'lazy', class: 'media-img' });
    const link = h(download ? 'a' : 'div', { class: 'media-frame', target: download ? '_blank' : null, rel: 'noopener noreferrer', 'aria-label': `Voir la photo en grand`, oncontextmenu: download ? null : (e) => e.preventDefault() }, img);
    box = h('figure', { class: 'media' + (large ? ' large' : '') }, link, actions);
    api.fileUrl(bucket, a.path).then((u) => { img.src = u; if (download) link.href = u; }).catch(() => {});
  } else if (k === 'video') {
    const v = h('video', { controls: true, playsinline: true, 'webkit-playsinline': true, preload: 'metadata', class: 'media-video', controlslist: download ? null : 'nodownload', oncontextmenu: download ? null : (e) => e.preventDefault() });
    box = h('figure', { class: 'media' + (large ? ' large' : '') }, h('div', { class: 'media-frame' }, v), actions);
    api.fileUrl(bucket, a.path).then((u) => { v.src = u + '#t=0.1'; }).catch(() => {});
  } else {
    box = h('div', { class: 'file-card' }, h('span', { class: 'file-ico ' + k }, icon(kindIcon(k))),
      h('div', { class: 'grow' }, h('div', { class: 'ell strong' }, niceName(a.name) || 'Document'), h('div', { class: 'muted small' }, [kindLabel(k), fmtBytes(a.size)].filter(Boolean).join(' · '))), actions);
  }
  if (!download && (k === 'pdf' || k === 'file')) {
    actions.prepend(openA); // lecture seule : on peut lire le document, sans bouton Télécharger
    api.fileUrl(bucket, a.path).then((u) => { openA.href = u; openA.removeAttribute('aria-disabled'); }).catch(() => {});
  }
  if (download) Promise.all([api.fileUrl(bucket, a.path), api.fileUrl(bucket, a.path, { download: a.name || true })]).then(([u, d]) => {
    openA.href = u; dlA.href = d; openA.removeAttribute('aria-disabled'); dlA.removeAttribute('aria-disabled');
  }).catch(() => { actions.replaceChildren(h('span', { class: 'muted small' }, 'Fichier indisponible')); });
  return box;
}

export function attachmentsView(list, bucket = 'chat', opts = {}) {
  if (!list || !list.length) return null;
  return h('div', { class: 'att-list' }, list.map((a) => mediaView(bucket, a, opts)));
}

/** Petite étiquette « 📷 Photo », « 🎤 Note vocale 0:12 »… pour les aperçus. */
export function attachmentChip(a) {
  if (!a) return null;
  const k = kindOf(a.mime, a.name);
  if (a.expired) return h('span', { class: 'att-tag ' + k }, icon(kindIcon(k)), 'Fichier expiré');
  return h('span', { class: 'att-tag ' + k }, icon(kindIcon(k)), k === 'audio' && a.dur ? `${kindLabel(k)} · ${fmtClock(a.dur)}` : k === 'file' || k === 'pdf' ? (niceName(a.name) || kindLabel(k)) : kindLabel(k));
}

/* ------------------------------------------------------------------ */
/* Enregistreur vocal lisible partout (iPhone, Android, ordinateur) :    */
/* AAC (.m4a) quand le navigateur sait le faire, sinon WAV.             */
/* ------------------------------------------------------------------ */
export async function startVoiceRecorder() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('L\'enregistrement vocal n\'est pas disponible sur cet appareil.');
  const AC = window.AudioContext || window.webkitAudioContext;
  const aac = window.MediaRecorder && ['audio/mp4;codecs=mp4a.40.2', 'audio/aac'].find((t) => MediaRecorder.isTypeSupported(t));
  const ctx = !aac && AC ? new AC() : null; // créé pendant le geste de l'utilisateur (exigé par iPhone)
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { if (ctx) ctx.close(); throw new Error('Autorise le micro dans ton navigateur pour envoyer une note vocale.'); }
  const t0 = Date.now();
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  if (aac) {
    const mr = new MediaRecorder(stream, { mimeType: aac, audioBitsPerSecond: 64000 }), chunks = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.start(1000);
    return {
      t0,
      stop: () => new Promise((res) => { mr.onstop = () => { stopTracks(); const f = new File(chunks, 'note-vocale.m4a', { type: 'audio/mp4' }); f.dur = Math.max(1, Math.round((Date.now() - t0) / 1000)); res(f); }; mr.stop(); }),
      cancel: () => { mr.onstop = stopTracks; mr.stop(); },
    };
  }
  if (!ctx) { stopTracks(); throw new Error('L\'enregistrement vocal n\'est pas disponible sur cet appareil.'); }
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), parts = [];
  proc.onaudioprocess = (e) => parts.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  src.connect(proc); proc.connect(ctx.destination);
  const end = () => { try { src.disconnect(); proc.disconnect(); } catch {} stopTracks(); ctx.close(); };
  return {
    t0,
    stop: async () => {
      end();
      const f = new File([encodeWav(parts, ctx.sampleRate, 16000)], 'note-vocale.wav', { type: 'audio/wav' });
      f.dur = Math.max(1, Math.round((Date.now() - t0) / 1000)); return f;
    },
    cancel: end,
  };
}
function encodeWav(parts, inRate, outRate) {
  const len = parts.reduce((s, p) => s + p.length, 0), all = new Float32Array(len);
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  const ratio = inRate / outRate, outLen = Math.floor(len / ratio), pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio)); let s = 0;
    for (let j = a; j < b; j++) s += all[j];
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a))); pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(buf);
  const w = (off, str) => { for (let i = 0; i < str.length; i++) d.setUint8(off + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); d.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, outRate, true);
  d.setUint32(28, outRate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return buf;
}

/** Fichiers déjà enregistrés d'un contenu, avec possibilité d'en retirer (formulaires de modification). */
export function keptFiles(existing = []) {
  const keep = [...existing];
  const box = h('div', { class: 'att-chips' });
  const paint = () => box.replaceChildren(...keep.map((x, i) => h('span', { class: 'att-chip' }, icon(kindIcon(kindOf(x.mime, x.name))), h('span', { class: 'grow ell' }, niceName(x.name)),
    h('button', { type: 'button', class: 'icon-btn xs', 'aria-label': `Retirer ${x.name}`, onclick: async () => { if (!(await confirmBox(`Retirer « ${niceName(x.name)} » ? Le fichier sera supprimé quand tu enregistreras.`, 'Retirer'))) return; keep.splice(i, 1); paint(); } }, icon('x')))));
  paint();
  return { node: box, list: () => keep.slice() };
}
