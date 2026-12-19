/* Réduit les photos avant l'envoi : nettes à l'écran, mais environ 10 fois plus légères.
   Les GIF (animés), SVG et petites images restent tels quels ; en cas d'échec, on garde l'original. */
const MAX_SIDE = 1600, QUALITY = 0.82, MIN_BYTES = 350 * 1024;

export async function shrinkImage(file) {
  try {
    if (!file || !/^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(file.type || '') || file.size < MIN_BYTES) return file;
    let src, w, ht;
    if ('createImageBitmap' in window) {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
      w = src.width; ht = src.height;
    } else {
      src = await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = URL.createObjectURL(file); });
      w = src.naturalWidth; ht = src.naturalHeight;
    }
    const k = Math.min(1, MAX_SIDE / Math.max(w, ht));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(ht * k);
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); // fond blanc pour les PNG transparents
    x.drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close(); else if (src.src) URL.revokeObjectURL(src.src);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    const out = new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
    if (file.dur) out.dur = file.dur;
    return out;
  } catch { return file; }
}
