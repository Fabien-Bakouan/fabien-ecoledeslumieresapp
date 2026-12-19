/* Photo de fond des discussions.
   - Photo PERSONNELLE : chacun la choisit pour une discussion ou un groupe ; elle n'est vue que par lui.
   - Photo DU GROUPE : posée par un responsable (groupe) ou le responsable de la commission ; vue par tous.
   La photo personnelle passe avant celle du groupe. */
import { h, icon, toast, openModal, confirmBox } from './util.js';
import { state } from './state.js';
import * as api from './api.js';
import { shrinkImage } from './image.js';

const pickImage = () => new Promise((res) => {
  const inp = h('input', { type: 'file', accept: 'image/*', class: 'sr' });
  inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); res(f || null); });
  document.body.append(inp); inp.click();
});

/** Charge et applique la photo de fond ; renvoie le bouton à placer dans l'en-tête. */
export function backgroundButton({ kind, target, apply, isGroup = kind !== 'dm' }) {
  let info = { mine: null, shared: null, can_shared: false };
  const current = () => info.mine || info.shared;
  const paint = async () => { const p = current(); apply(p ? await api.signedUrl(p).catch(() => null) : null); };
  api.chatBackground(kind, target).then((r) => { if (r) info = { ...info, ...r }; return paint(); }).catch(() => {});

  async function choose(shared, close) {
    const f = await pickImage(); if (!f) return;
    if (!/^image\//.test(f.type || '')) { toast('Choisis une photo.', true); return; }
    toast('Envoi de la photo…');
    try {
      const path = await api.uploadBackground(state.userId, await shrinkImage(f));
      const old = shared ? info.shared : info.mine;
      if (shared) { await api.setSharedBackground(kind, target, path); info.shared = path; }
      else { await api.setMyBackground(kind, target, path); info.mine = path; }
      if (old && old.startsWith(state.userId + '/')) api.removeOwnFile(old);
      await paint(); close(); toast(shared ? 'Photo de fond du groupe mise à jour' : 'Photo de fond enregistrée');
    } catch (e) { toast(e.message, true); }
  }
  async function remove(shared, close) {
    if (!(await confirmBox(shared ? 'Retirer la photo de fond pour tout le groupe ?' : 'Retirer ta photo de fond ?', 'Retirer'))) return;
    try {
      const old = shared ? info.shared : info.mine;
      if (shared) { await api.setSharedBackground(kind, target, null); info.shared = null; }
      else { await api.setMyBackground(kind, target, null); info.mine = null; }
      if (old && old.startsWith(state.userId + '/')) api.removeOwnFile(old);
      await paint(); close(); toast('Photo de fond retirée');
    } catch (e) { toast(e.message, true); }
  }

  async function open() {
    const prev = h('div', { class: 'bg-preview' }, 'Fond habituel');
    const p = current();
    if (p) api.signedUrl(p).then((u) => { if (u) { prev.style.setProperty('--chat-photo', `url("${u}")`); prev.classList.add('has-photo'); } }).catch(() => {});
    const body = h('div', { class: 'stack' }, prev);
    let close = () => {};
    body.append(h('section', { class: 'bg-sec' },
      h('strong', null, 'Ma photo de fond'),
      h('span', { class: 'muted small' }, isGroup ? 'Visible par toi seul. Les autres membres ne la voient pas.' : 'Visible par toi seul. L\'autre personne ne la voit pas.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary sm', type: 'button', onclick: () => choose(false, close) }, icon('image'), info.mine ? 'Changer' : 'Choisir une photo'),
        info.mine ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => remove(false, close) }, 'Retirer') : null)));
    if (isGroup && info.can_shared) {
      body.append(h('section', { class: 'bg-sec card' },
        h('strong', null, 'Photo de fond du groupe'),
        h('span', { class: 'muted small' }, 'Visible par tous les membres du groupe (sauf ceux qui ont choisi leur propre photo).'),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => choose(true, close) }, icon('users'), info.shared ? 'Changer pour tous' : 'Choisir pour tous'),
          info.shared ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => remove(true, close) }, 'Retirer pour tous') : null)));
    } else if (isGroup && info.shared) {
      body.append(h('p', { class: 'muted small' }, 'Un responsable a choisi une photo de fond pour tout le groupe. Ta photo personnelle, si tu en mets une, passe avant.'));
    }
    close = openModal('Photo de fond', body);
  }
  return h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Photo de fond', title: 'Photo de fond', onclick: open }, icon('image'));
}
