import { h, icon, toast, fmtBytes, slug } from './util.js';
import * as api from './api.js';

export const MAX_FILES = 3, MAX_BYTES = 25 * 1024 * 1024;
let n = 0;

/** Sélecteur de pièces jointes (images, vidéos, documents) : 3 fichiers de 25 Mo maximum. */
export function attachPicker() {
  const id = `att${++n}`, files = [];
  const list = h('div', { class: 'pills' });
  const paint = () => list.replaceChildren(...files.map((f, i) => h('span', { class: 'pill' }, `${f.name} (${fmtBytes(f.size)})`,
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Retirer ${f.name}`, onclick: () => { files.splice(i, 1); paint(); } }, icon('x')))));
  const input = h('input', { type: 'file', multiple: true, class: 'sr', id, onchange: () => {
    for (const f of input.files) {
      if (files.length >= MAX_FILES) { toast(`${MAX_FILES} fichiers au maximum par message.`, true); break; }
      if (f.size > MAX_BYTES) { toast(`« ${f.name} » dépasse 25 Mo.`, true); continue; }
      files.push(f);
    }
    input.value = ''; paint();
  } });
  return { node: h('div', { class: 'stack' }, h('label', { class: 'btn sm ghost', for: id }, icon('link'), 'Joindre image, vidéo ou document'), input, list),
    list, files: () => files.slice(), clear: () => { files.length = 0; paint(); },
    add: (f) => { if (files.length >= MAX_FILES) { toast(`${MAX_FILES} fichiers au maximum par message.`, true); return false; } files.push(f); paint(); return true; } };
}

/** Envoie les fichiers dans le stockage « chat » et renvoie la liste à enregistrer avec le message. */
export async function uploadAll(prefix, files) {
  const out = [];
  for (const f of files) {
    const path = `${prefix}${crypto.randomUUID()}-${slug(f.name)}`;
    await api.uploadTo('chat', path, f);
    out.push({ path, name: f.name, mime: (f.type || '').split(';')[0], size: f.size, ...(f.dur ? { dur: f.dur } : {}) });
  }
  return out;
}

export function attachmentsView(list) {
  if (!list || !list.length) return null;
  return h('div', { class: 'stack' }, list.map((a) => {
    const isImg = /^image\//.test(a.mime || ''), isVid = /^video\//.test(a.mime || ''), isAud = /^audio\//.test(a.mime || '');
    const link = isAud ? h('span') : h('a', { class: 'pill', href: '#', target: '_blank', rel: 'noopener noreferrer' }, icon('link'), `${a.name} (${fmtBytes(a.size)})`);
    const box = h('div', { class: 'stack' });
    api.fileUrl('chat', a.path).then((u) => {
      link.href = u;
      if (isImg) box.prepend(h('img', { src: u, alt: a.name, loading: 'lazy', class: 'att-img' }));
      if (isAud) { box.replaceChildren(h('audio', { src: u, controls: true, preload: 'metadata', class: 'att-audio', 'aria-label': 'Note vocale' })); return; }
      if (isVid) box.prepend(h('video', { src: u, controls: true, preload: 'metadata', class: 'att-img' }));
    }).catch(() => { link.removeAttribute && link.removeAttribute('href'); });
    if (!isAud) box.append(link);
    return box;
  }));
}
