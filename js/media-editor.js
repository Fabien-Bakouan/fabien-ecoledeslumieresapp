/* Éditeur de photos et vidéos avant l'envoi, façon WhatsApp.
   - aperçu de chaque fichier, miniatures, ajout et retrait
   - photos : recadrage (libre, carré, 4:3, 16:9) et rotation
   - vidéos : choix du passage à envoyer (durée maximale réglable), recadrage, son coupé
   - une légende par fichier
   Les vidéos modifiées sont « rejouées » dans un canevas et réenregistrées par le navigateur
   (MediaRecorder) : la préparation dure à peu près la durée du passage choisi. */
import { h, icon, toast, confirmBox, fmtBytes } from './util.js';

const MAX_ITEMS = 10;
const MAX_BYTES = 50 * 1024 * 1024;
const RATIOS = [['free', 'Libre', 0], ['1', 'Carré', 1], ['43', '4:3', 4 / 3], ['169', '16:9', 16 / 9]];
const kindOfFile = (f) => (/^image\//.test(f.type) && !/svg/.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : 'file');
const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const once = (el, ev) => new Promise((res, rej) => { el.addEventListener(ev, res, { once: true }); el.addEventListener('error', () => rej(new Error('Lecture impossible')), { once: true }); });

/* Prise en charge du réenregistrement vidéo par ce navigateur. */
export function videoEditSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}
function recMime() {
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return c.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || '';
}

async function probeVideo(url) {
  const v = h('video', { muted: true, playsinline: true, preload: 'metadata' });
  v.muted = true; v.src = url;
  await once(v, 'loadedmetadata');
  if (!isFinite(v.duration)) { v.currentTime = 1e7; await once(v, 'seeked').catch(() => {}); v.currentTime = 0; }
  return { duration: v.duration || 0, w: v.videoWidth, h: v.videoHeight, v };
}

async function videoThumbs(url, duration, n) {
  const out = [];
  try {
    const v = h('video', { muted: true, playsinline: true, preload: 'auto' }); v.muted = true; v.src = url;
    await once(v, 'loadeddata');
    const c = document.createElement('canvas'); const ratio = v.videoWidth / v.videoHeight || 1.6;
    c.height = 60; c.width = Math.round(60 * ratio);
    const g = c.getContext('2d');
    for (let i = 0; i < n; i++) {
      v.currentTime = Math.min(duration - 0.1, (duration * (i + 0.5)) / n);
      await once(v, 'seeked');
      g.drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.6));
    }
  } catch { /* pas de miniatures : une barre unie suffit */ }
  return out;
}

async function loadImage(url) { const img = new Image(); img.src = url; await img.decode(); return img; }

/* Photo : rotation puis recadrage, renvoie un nouveau fichier JPEG. */
async function renderImage(item) {
  const img = await loadImage(item.url);
  const rot = item.rot % 360, turned = rot === 90 || rot === 270;
  const W = turned ? img.naturalHeight : img.naturalWidth, H = turned ? img.naturalWidth : img.naturalHeight;
  const c1 = document.createElement('canvas'); c1.width = W; c1.height = H;
  const g1 = c1.getContext('2d'); g1.translate(W / 2, H / 2); g1.rotate((rot * Math.PI) / 180); g1.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  const cr = item.crop || { x: 0, y: 0, w: 1, h: 1 };
  let cw = Math.round(cr.w * W), ch = Math.round(cr.h * H);
  const scale = Math.min(1, 2560 / Math.max(cw, ch));
  const c2 = document.createElement('canvas'); c2.width = Math.max(1, Math.round(cw * scale)); c2.height = Math.max(1, Math.round(ch * scale));
  c2.getContext('2d').drawImage(c1, Math.round(cr.x * W), Math.round(cr.y * H), cw, ch, 0, 0, c2.width, c2.height);
  const blob = await new Promise((res) => c2.toBlob(res, 'image/jpeg', 0.9));
  return new File([blob], item.file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/* Vidéo : rejoue le passage choisi dans un canevas (recadré) et le réenregistre. */
async function renderVideo(item, audioCtx, onProgress, signal) {
  const mime = recMime();
  if (!mime) throw new Error('Ton navigateur ne sait pas préparer une vidéo. Choisis une vidéo de 3 minutes au plus, sans la modifier.');
  const v = h('video', { playsinline: true, preload: 'auto' }); v.src = item.url; v.playsInline = true;
  await once(v, 'loadeddata');
  const cr = item.crop || { x: 0, y: 0, w: 1, h: 1 };
  const sw = v.videoWidth * cr.w, sh = v.videoHeight * cr.h;
  const scale = Math.min(1, 1280 / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.max(2, Math.round((sw * scale) / 2) * 2); c.height = Math.max(2, Math.round((sh * scale) / 2) * 2);
  const g = c.getContext('2d');
  const stream = c.captureStream(30);
  if (!item.mute && audioCtx) {
    try {
      const src = audioCtx.createMediaElementSource(v); const dest = audioCtx.createMediaStreamDestination(); src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch { v.muted = true; }
  } else v.muted = true;
  const dur = item.end - item.start;
  const vbps = Math.max(600000, Math.min(2500000, Math.floor((45 * 8 * 1024 * 1024) / dur) - 160000));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: vbps, audioBitsPerSecond: 128000 });
  const chunks = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec.onstop = res; });
  v.currentTime = item.start; await once(v, 'seeked');
  const draw = () => g.drawImage(v, v.videoWidth * cr.x, v.videoHeight * cr.y, sw, sh, 0, 0, c.width, c.height);
  draw();
  rec.start(1000);
  await v.play();
  await new Promise((resolve) => {
    let over = false;
    const end = () => { if (over) return; over = true; clearInterval(watch); resolve(); };
    const tick = () => {
      if (over) return;
      if (signal.aborted || v.ended || v.currentTime >= item.end) { end(); return; }
      draw(); onProgress(clamp((v.currentTime - item.start) / dur, 0, 1));
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
    };
    // la dernière image ne rappelle plus requestVideoFrameCallback : on surveille aussi la fin de lecture
    const watch = setInterval(() => { if (signal.aborted || v.ended || v.currentTime >= item.end - 0.02) { draw(); end(); } }, 200);
    v.addEventListener('ended', end, { once: true });
    tick();
  });
  v.pause(); rec.stop(); await done;
  stream.getTracks().forEach((t) => t.stop());
  if (signal.aborted) throw new Error('annulé');
  const type = mime.split(';')[0];
  const f = new File(chunks, item.file.name.replace(/\.[^.]+$/, '') + (type === 'video/mp4' ? '.mp4' : '.webm'), { type });
  f.dur = Math.round(dur);
  return f;
}

/**
 * Ouvre l'éditeur. Renvoie une promesse : null si on annule, sinon [{ file, caption }] dans l'ordre choisi.
 * opts.maxVideo : durée maximale d'une vidéo en secondes (0 = pas de limite).
 */
export function openMediaEditor(files, opts = {}) {
  const maxVideo = opts.maxVideo || 0;
  return new Promise((resolve) => {
    const items = [];
    let cur = 0, closed = false, mode = 'view';
    const root = h('div', { class: 'med-ed', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Préparer l\'envoi' });
    const topL = h('div', { class: 'med-top-l' }), topR = h('div', { class: 'med-top-r' });
    const stage = h('div', { class: 'med-stage' });
    const trim = h('div', { class: 'med-trim', hidden: true });
    const info = h('div', { class: 'med-info' });
    const thumbs = h('div', { class: 'med-thumbs' });
    const caption = h('textarea', { class: 'med-cap', rows: 1, maxlength: 1000, placeholder: 'Ajouter une légende…', 'aria-label': 'Légende' });
    const sendBtn = h('button', { type: 'button', class: 'med-send', 'aria-label': 'Envoyer' }, icon('send'));
    const bottom = h('div', { class: 'med-bottom' }, caption, sendBtn);
    const cropBar = h('div', { class: 'med-cropbar', hidden: true });
    const busyBox = h('div', { class: 'med-busy', hidden: true });
    const addIn = h('input', { type: 'file', multiple: true, class: 'sr', accept: opts.accept || 'image/*,video/*' });
    root.append(h('div', { class: 'med-top' }, topL, topR), stage, trim, info, thumbs, cropBar, bottom, busyBox, addIn);

    const finish = (val) => {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey);
      root.remove(); document.body.classList.remove('med-open');
      if (!val) items.forEach((it) => URL.revokeObjectURL(it.url));
      resolve(val);
    };
    const onKey = (e) => { if (e.key === 'Escape' && mode === 'view' && busyBox.hidden) askClose(); };
    document.addEventListener('keydown', onKey);
    const askClose = async () => { if (await confirmBox('Abandonner l\'envoi de ces fichiers ?', 'Abandonner')) finish(null); };

    async function addFiles(list) {
      for (const f of list) {
        if (items.length >= MAX_ITEMS) { toast(`${MAX_ITEMS} fichiers au maximum par envoi.`, true); break; }
        const it = { file: f, kind: kindOfFile(f), url: URL.createObjectURL(f), caption: '', rot: 0, crop: null, mute: false, start: 0, end: 0, duration: 0, thumbs: null };
        if (it.kind === 'video') {
          try { const p = await probeVideo(it.url); it.duration = p.duration; it.vw = p.w; it.vh = p.h; } catch { it.duration = 0; }
          it.end = maxVideo && it.duration > maxVideo ? maxVideo : it.duration;
          if (maxVideo && it.duration > maxVideo && !videoEditSupported()) { toast(`« ${f.name} » dure plus de ${clock(maxVideo)} et ce navigateur ne peut pas la couper.`, true); URL.revokeObjectURL(it.url); continue; }
        } else if (it.kind !== 'image' && f.size > MAX_BYTES) { toast(`« ${f.name} » dépasse 50 Mo.`, true); URL.revokeObjectURL(it.url); continue; }
        items.push(it);
      }
    }
    addIn.addEventListener('change', async () => { const n = items.length; await addFiles([...addIn.files]); addIn.value = ''; if (items.length > n) cur = items.length - 1; paint(); });
    caption.addEventListener('input', () => { if (items[cur]) items[cur].caption = caption.value; });

    /* ---------- affichage principal ---------- */
    let stageVideo = null;
    function paintStage() {
      const it = items[cur];
      stageVideo = null; trim.hidden = true;
      if (!it) { fill(stage, ); return; }
      if (it.kind === 'image') {
        const cv = h('canvas', { class: 'med-canvas' });
        fill(stage, cv);
        drawImagePreview(it, cv);
      } else if (it.kind === 'video') {
        const v = h('video', { class: 'med-video', playsinline: true, preload: 'metadata' }); v.playsInline = true; v.src = it.url; v.muted = it.mute;
        const play = h('button', { type: 'button', class: 'med-play', 'aria-label': 'Lire' }, icon('play'));
        const wrap = h('div', { class: 'med-vwrap' }, v, play);
        const toggle = () => { if (v.paused) { if (v.currentTime < it.start || v.currentTime >= it.end - 0.05) v.currentTime = it.start; v.play().catch(() => {}); } else v.pause(); };
        play.addEventListener('click', toggle); v.addEventListener('click', toggle);
        v.addEventListener('play', () => { play.hidden = true; }); v.addEventListener('pause', () => { play.hidden = false; });
        v.addEventListener('timeupdate', () => { if (v.currentTime >= it.end) { v.pause(); v.currentTime = it.start; } });
        v.addEventListener('loadedmetadata', () => { v.currentTime = it.start + 0.05; }, { once: true });
        if (it.crop) applyVideoCropView(wrap, v, it);
        fill(stage, wrap); stageVideo = v;
        paintTrim(it);
      } else {
        fill(stage, h('div', { class: 'med-file' }, icon('file'), h('strong', null, it.file.name), h('span', null, fmtBytes(it.file.size))));
      }
    }
    async function drawImagePreview(it, cv) {
      const img = await loadImage(it.url).catch(() => null); if (!img) return;
      const rot = it.rot % 360, turned = rot === 90 || rot === 270;
      const W = turned ? img.naturalHeight : img.naturalWidth, H = turned ? img.naturalWidth : img.naturalHeight;
      const cr = mode === 'crop' ? { x: 0, y: 0, w: 1, h: 1 } : (it.crop || { x: 0, y: 0, w: 1, h: 1 });
      const box = stage.getBoundingClientRect();
      const sw = cr.w * W, sh = cr.h * H;
      const k = Math.min((box.width || 360) / sw, (box.height || 400) / sh, 1) * (window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(sw * k)); cv.height = Math.max(1, Math.round(sh * k));
      const g = cv.getContext('2d');
      g.save(); g.scale(k, k); g.translate(-cr.x * W, -cr.y * H); g.translate(W / 2, H / 2); g.rotate((rot * Math.PI) / 180);
      g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2); g.restore();
      cv.dataset.w = W; cv.dataset.h = H;
      return cv;
    }
    function applyVideoCropView(wrap, v, it) {
      // aperçu du recadrage : on agrandit la vidéo dans un cadre qui ne montre que la zone gardée
      const c = it.crop; wrap.classList.add('cropped');
      const ar = ((it.vw || 16) * c.w) / ((it.vh || 9) * c.h);
      wrap.style.setProperty('--ar', String(ar));
      v.style.setProperty('width', `${100 / c.w}%`); v.style.setProperty('height', `${100 / c.h}%`);
      v.style.setProperty('left', `${(-c.x / c.w) * 100}%`); v.style.setProperty('top', `${(-c.y / c.h) * 100}%`);
    }

    /* ---------- découpe de vidéo ---------- */
    function paintTrim(it) {
      if (!it.duration) { trim.hidden = true; return; }
      trim.hidden = false;
      const strip = h('div', { class: 'med-strip' });
      const sel = h('div', { class: 'med-sel' }, h('span', { class: 'med-h l', 'aria-label': 'Début' }), h('span', { class: 'med-h r', 'aria-label': 'Fin' }));
      const shadeL = h('div', { class: 'med-shade' }), shadeR = h('div', { class: 'med-shade' });
      const times = h('span'), badge = h('span', { class: 'med-badge' });
      const note = maxVideo && it.duration > maxVideo ? h('p', { class: 'med-note' }, `Vidéo de ${clock(it.duration)} : choisis le passage à envoyer (${clock(maxVideo)} au maximum).`) : null;
      strip.append(shadeL, shadeR, sel);
      const place = () => {
        const a = (it.start / it.duration) * 100, b = (it.end / it.duration) * 100;
        sel.style.setProperty('left', `${a}%`); sel.style.setProperty('width', `${b - a}%`);
        shadeL.style.setProperty('left', '0'); shadeL.style.setProperty('width', `${a}%`);
        shadeR.style.setProperty('left', `${b}%`); shadeR.style.setProperty('width', `${100 - b}%`);
        times.textContent = `De ${clock(it.start)} à ${clock(it.end)}`;
        const len = it.end - it.start; badge.textContent = maxVideo ? `${clock(len)} / ${clock(maxVideo)} max` : clock(len);
        badge.classList.toggle('over', !!maxVideo && len > maxVideo + 0.5);
        paintInfo();
      };
      place();
      if (it.thumbs) it.thumbs.forEach((d) => { const i = h('i'); i.style.setProperty('background-image', `url("${d}")`); strip.prepend(i); });
      else videoThumbs(it.url, it.duration, 8).then((list) => { it.thumbs = list.reverse(); if (items[cur] === it) list.forEach((d) => { const i = h('i'); i.style.setProperty('background-image', `url("${d}")`); strip.prepend(i); }); it.thumbs = list; });
      let drag = null;
      const timeAt = (x) => { const r = strip.getBoundingClientRect(); return clamp(((x - r.left) / r.width) * it.duration, 0, it.duration); };
      strip.addEventListener('pointerdown', (e) => {
        const t = timeAt(e.clientX);
        const which = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : (t > it.start && t < it.end ? 'm' : Math.abs(t - it.start) < Math.abs(t - it.end) ? 'l' : 'r');
        drag = { which, t0: t, s0: it.start, e0: it.end }; strip.setPointerCapture(e.pointerId); e.preventDefault();
        if (stageVideo) stageVideo.pause();
      });
      strip.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const t = timeAt(e.clientX), minLen = Math.min(1, it.duration);
        if (drag.which === 'l') { it.start = clamp(t, 0, it.end - minLen); if (maxVideo && it.end - it.start > maxVideo) it.end = it.start + maxVideo; }
        else if (drag.which === 'r') { it.end = clamp(t, it.start + minLen, it.duration); if (maxVideo && it.end - it.start > maxVideo) it.start = it.end - maxVideo; }
        else { const len = drag.e0 - drag.s0; it.start = clamp(drag.s0 + (t - drag.t0), 0, it.duration - len); it.end = it.start + len; }
        place();
        if (stageVideo) stageVideo.currentTime = drag.which === 'r' ? it.end : it.start;
      });
      const up = () => { if (drag && stageVideo) stageVideo.currentTime = it.start; drag = null; };
      strip.addEventListener('pointerup', up); strip.addEventListener('pointercancel', up);
      fill(trim, strip, h('div', { class: 'med-times' }, times, badge), note);
    }

    /* ---------- recadrage ---------- */
    function openCrop() {
      const it = items[cur]; if (!it || it.kind === 'file') return;
      if (it.kind === 'video' && !videoEditSupported()) { toast('Ce navigateur ne peut pas recadrer une vidéo.', true); return; }
      mode = 'crop'; if (stageVideo) stageVideo.pause();
      let crop = { ...(it.crop || { x: 0, y: 0, w: 1, h: 1 }) }, ratio = 0;
      const wrap = h('div', { class: 'med-cropwrap' });
      const frame = h('div', { class: 'med-frame' }, ['nw', 'ne', 'sw', 'se'].map((c) => h('span', { class: 'med-corner ' + c, 'data-c': c })));
      let natW = 1, natH = 1;
      const setFrame = () => { frame.style.setProperty('left', `${crop.x * 100}%`); frame.style.setProperty('top', `${crop.y * 100}%`); frame.style.setProperty('width', `${crop.w * 100}%`); frame.style.setProperty('height', `${crop.h * 100}%`); };
      const fitRatio = () => {
        if (!ratio) return;
        // garde le centre, ajuste la hauteur au format choisi
        const cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
        let w = crop.w, hh = (w * natW) / (natH * ratio);
        if (hh > 1) { hh = 1; w = (hh * natH * ratio) / natW; }
        crop = { w, h: hh, x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - hh / 2, 0, 1 - hh) }; setFrame();
      };
      const draw = async () => {
        if (it.kind === 'image') { const cv = h('canvas', { class: 'med-canvas' }); fill(wrap, cv, frame); await drawImagePreview(it, cv); natW = +cv.dataset.w || 1; natH = +cv.dataset.h || 1; }
        else {
          const cv = h('canvas', { class: 'med-canvas' }); fill(wrap, cv, frame);
          const v = h('video', { muted: true, playsinline: true, preload: 'auto' }); v.muted = true; v.src = it.url;
          await once(v, 'loadeddata').catch(() => {}); v.currentTime = it.start + 0.1; await once(v, 'seeked').catch(() => {});
          natW = v.videoWidth || 16; natH = v.videoHeight || 9;
          const box = stage.getBoundingClientRect(); const k = Math.min((box.width || 360) / natW, (box.height || 400) / natH) * (window.devicePixelRatio || 1);
          cv.width = Math.round(natW * k); cv.height = Math.round(natH * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        }
        setFrame();
      };
      fill(stage, wrap); trim.hidden = true; draw();
      let drag = null;
      wrap.addEventListener('pointerdown', (e) => {
        const r = wrap.getBoundingClientRect(); const c = e.target.dataset && e.target.dataset.c;
        if (!c && !e.target.closest('.med-frame')) return;
        drag = { c: c || 'move', x0: (e.clientX - r.left) / r.width, y0: (e.clientY - r.top) / r.height, start: { ...crop }, r };
        wrap.setPointerCapture(e.pointerId); e.preventDefault();
      });
      wrap.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const x = clamp((e.clientX - drag.r.left) / drag.r.width, 0, 1), y = clamp((e.clientY - drag.r.top) / drag.r.height, 0, 1);
        const s = drag.start, min = 0.08;
        if (drag.c === 'move') { crop.x = clamp(s.x + x - drag.x0, 0, 1 - s.w); crop.y = clamp(s.y + y - drag.y0, 0, 1 - s.h); }
        else {
          let x1 = s.x, y1 = s.y, x2 = s.x + s.w, y2 = s.y + s.h;
          if (drag.c.includes('w')) x1 = clamp(x, 0, x2 - min); else x2 = clamp(x, x1 + min, 1);
          if (drag.c.includes('n')) y1 = clamp(y, 0, y2 - min); else y2 = clamp(y, y1 + min, 1);
          if (ratio) { // la largeur commande, la hauteur suit le format
            const hh = ((x2 - x1) * natW) / (natH * ratio);
            if (drag.c.includes('n')) y1 = y2 - hh; else y2 = y1 + hh;
            if (y1 < 0 || y2 > 1) return;
          }
          crop = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        }
        setFrame();
      });
      const up = () => { drag = null; }; wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
      const rbtns = RATIOS.map(([k, l, r]) => h('button', { type: 'button', class: 'med-ratio' + (r === ratio ? ' on' : ''), onclick: (e) => { ratio = r; cropBar.querySelectorAll('.med-ratio').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); fitRatio(); } }, l));
      const rotBtn = it.kind === 'image' ? h('button', { type: 'button', class: 'med-ic', 'aria-label': 'Faire pivoter', title: 'Faire pivoter', onclick: async () => { it.rot = (it.rot + 90) % 360; crop = { x: 0, y: 0, w: 1, h: 1 }; await draw(); fitRatio(); } }, icon('rotate')) : null;
      const close = (save) => { if (save) it.crop = crop.w > 0.995 && crop.h > 0.995 ? null : crop; mode = 'view'; cropBar.hidden = true; bottom.hidden = false; thumbs.hidden = false; info.hidden = false; paint(); };
      fill(cropBar, h('div', { class: 'med-ratios' }, rbtns, rotBtn),
        h('div', { class: 'med-cropbtns' }, h('button', { type: 'button', class: 'med-cancel', onclick: () => close(false) }, 'Annuler'), h('button', { type: 'button', class: 'med-ok', onclick: () => close(true) }, 'OK')));
      cropBar.hidden = false; bottom.hidden = true; thumbs.hidden = true; info.hidden = true;
      paintTop();
    }

    /* ---------- barres ---------- */
    function paintTop() {
      const it = items[cur];
      fill(topL, mode === 'crop' ? h('span', { class: 'med-title' }, 'Recadrer') : h('button', { type: 'button', class: 'med-ic', 'aria-label': 'Fermer', onclick: askClose }, icon('x')));
      if (mode === 'crop' || !it) { fill(topR, ); return; }
      fill(topR, 
        it.kind !== 'file' ? h('button', { type: 'button', class: 'med-ic', 'aria-label': 'Recadrer', title: 'Recadrer', onclick: openCrop }, icon('crop')) : null,
        it.kind === 'image' ? h('button', { type: 'button', class: 'med-ic', 'aria-label': 'Faire pivoter', title: 'Faire pivoter', onclick: () => { it.rot = (it.rot + 90) % 360; it.crop = null; paint(); } }, icon('rotate')) : null,
        it.kind === 'video' ? h('button', { type: 'button', class: 'med-ic' + (it.mute ? ' on' : ''), 'aria-label': it.mute ? 'Remettre le son' : 'Couper le son', title: it.mute ? 'Remettre le son' : 'Couper le son', onclick: () => { if (!it.mute && !videoEditSupported()) { toast('Ce navigateur ne peut pas couper le son.', true); return; } it.mute = !it.mute; if (stageVideo) stageVideo.muted = it.mute; paintTop(); paintInfo(); } }, icon(it.mute ? 'mute' : 'volume')) : null,
        h('button', { type: 'button', class: 'med-ic', 'aria-label': 'Retirer ce fichier', title: 'Retirer', onclick: async () => {
          if (!(await confirmBox('Retirer ce fichier de l\'envoi ?', 'Retirer'))) return;
          URL.revokeObjectURL(it.url); items.splice(cur, 1); if (!items.length) { finish(null); return; } cur = Math.min(cur, items.length - 1); paint();
        } }, icon('trash')));
    }
    function paintInfo() {
      const it = items[cur]; if (!it) return;
      const what = it.kind === 'image' ? 'Photo' : it.kind === 'video' ? 'Vidéo' : 'Fichier';
      const extra = it.kind === 'video' ? [clock(it.end - it.start), it.mute ? 'sans le son' : null] : [];
      info.textContent = [`${what} ${cur + 1} sur ${items.length}`, ...extra, opts.target ? `pour ${opts.target}` : null].filter(Boolean).join(' · ');
    }
    function paintThumbs() {
      fill(thumbs, ...items.map((it, i) => {
        const inner = it.kind === 'image' ? h('img', { src: it.url, alt: '' }) : it.kind === 'video' ? h('video', { src: it.url + '#t=0.1', muted: true, playsinline: true, preload: 'metadata' }) : icon('file');
        return h('button', { type: 'button', class: 'med-th' + (i === cur ? ' on' : ''), 'aria-label': `Fichier ${i + 1}`, onclick: () => { cur = i; paint(); } }, inner,
          it.kind === 'video' ? h('span', { class: 'med-d' }, `▶ ${clock(it.end - it.start)}`) : null, it.caption ? h('span', { class: 'med-capdot', 'aria-hidden': 'true' }) : null);
      }), items.length < MAX_ITEMS ? h('button', { type: 'button', class: 'med-th add', 'aria-label': 'Ajouter des photos ou vidéos', onclick: () => addIn.click() }, icon('plus')) : null);
    }
    function paint() {
      if (!items.length) return;
      paintTop(); paintStage(); paintInfo(); paintThumbs();
      caption.value = items[cur].caption || '';
    }

    /* ---------- envoi ---------- */
    sendBtn.addEventListener('click', async () => {
      if (!busyBox.hidden) return;
      // contexte audio créé tout de suite (au toucher) : obligatoire sur iPhone pour garder le son
      let audioCtx = null;
      const needVideo = items.some((it) => it.kind === 'video' && needsRender(it));
      if (needVideo && !items.every((it) => it.kind !== 'video' || !needsRender(it) || it.mute)) {
        try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch { audioCtx = null; }
      }
      const ctl = new AbortController();
      const bar = h('div', { class: 'med-prog' }, h('i'));
      const label = h('strong', null, 'Préparation…');
      fill(busyBox, h('div', { class: 'med-busycard' }, label, bar, h('p', { class: 'small' }, 'Garde l\'écran allumé et l\'application ouverte pendant la préparation.'),
        h('button', { type: 'button', class: 'med-cancel', onclick: () => ctl.abort() }, 'Annuler')));
      busyBox.hidden = false;
      const out = [];
      try {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const setP = (p) => { bar.firstChild.style.setProperty('width', `${Math.round(p * 100)}%`); };
          setP(0);
          let f = it.file;
          if (it.kind === 'image' && (it.rot || it.crop)) { label.textContent = `Préparation de la photo ${i + 1}…`; f = await renderImage(it); }
          else if (it.kind === 'video' && needsRender(it)) {
            label.textContent = `Préparation de la vidéo ${i + 1} (${clock(it.end - it.start)})…`;
            f = await renderVideo(it, audioCtx, (p) => { setP(p); label.textContent = `Préparation de la vidéo ${i + 1} : ${Math.round(p * 100)} %`; }, ctl.signal);
          } else if (it.kind === 'video' && it.duration) f.dur = Math.round(it.duration);
          if (f.size > MAX_BYTES) throw new Error(`Le fichier ${i + 1} pèse ${fmtBytes(f.size)} : la limite est de 50 Mo. Choisis un passage plus court ou mets la vidéo sur YouTube.`);
          if (ctl.signal.aborted) throw new Error('annulé');
          out.push({ file: f, caption: (it.caption || '').trim(), kind: it.kind });
        }
      } catch (e) {
        busyBox.hidden = true; if (audioCtx) audioCtx.close().catch(() => {});
        if (e.message !== 'annulé') toast(e.message, true);
        return;
      }
      if (audioCtx) audioCtx.close().catch(() => {});
      items.forEach((it) => URL.revokeObjectURL(it.url));
      finish(out);
    });
    function needsRender(it) {
      return !!(it.crop || it.mute || it.start > 0.05 || (it.duration && it.end < it.duration - 0.05));
    }

    (async () => {
      document.body.classList.add('med-open');
      document.body.append(root);
      fill(busyBox, h('div', { class: 'med-busycard' }, h('strong', null, 'Ouverture…'))); busyBox.hidden = false;
      await addFiles([...files]);
      busyBox.hidden = true;
      if (!items.length) { finish(null); return; }
      paint();
    })();
  });
}

/* Légendes : une seule légende pour tout l'envoi devient le texte du message ;
   plusieurs légendes différentes restent attachées à chaque fichier. */
export function splitCaptions(results, text = '') {
  const caps = results.map((r) => r.caption).filter(Boolean);
  const unique = [...new Set(caps)];
  if (unique.length <= 1) return { body: [text, unique[0] || ''].filter(Boolean).join('\n'), captions: results.map(() => '') };
  return { body: text, captions: results.map((r) => r.caption || '') };
}
