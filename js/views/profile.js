import { h, icon, toast, busy, clear, confirmBox } from '../util.js';
import { state } from '../state.js';
import * as api from '../api.js';
import { COUNTRIES, NATIONALITIES, JOBS, VIS_KEYS } from '../data.js';
import { avatar, pageHead } from '../ui.js';

let uid = 0;

/** Redimensionne et recadre la photo en carré 512 px (JPEG) avant l'envoi. */
async function squareJpeg(file, size = 512) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image illisible.'))), 'image/jpeg', 0.85));
}

/**
 * Formulaire de profil. Sert au membre (son propre profil) et à l'administrateur (celui d'un autre).
 */
export function profileForm(profile, { onSaved } = {}) {
  const n = ++uid, id = (k) => `pf${n}-${k}`;
  const p = { ...profile };
  const vis = { ...(profile.visibility || {}) };
  const visBtns = {};
  const R = {}; // références aux champs

  /* ---- bouton de visibilité ---- */
  function visToggle(key) {
    const b = h('button', { type: 'button', class: 'vis' });
    const paint = () => { const on = !!vis[key]; b.setAttribute('aria-pressed', String(on)); b.replaceChildren(icon(on ? 'eye' : 'eyeoff'), on ? 'Visible' : 'Masqué'); b.setAttribute('aria-label', `${VIS_KEYS[key]} : ${on ? 'visible' : 'masqué'} pour les autres membres. Cliquer pour changer.`); };
    b.addEventListener('click', () => { vis[key] = !vis[key]; paint(); });
    visBtns[key] = paint; paint(); return b;
  }
  const field = (label, input, key, hint, forId) => h('div', { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { for: forId }, label), key ? visToggle(key) : null), input, hint ? h('span', { class: 'hint' }, hint) : null);

  /* ---- photo ---- */
  const photoBox = h('div'); const paintPhoto = () => photoBox.replaceChildren(avatar({ ...p }, 'lg'));
  paintPhoto();
  const fileIn = h('input', { type: 'file', accept: 'image/*', class: 'sr', id: id('photo'), onchange: async () => {
    const f = fileIn.files[0]; if (!f) return;
    try {
      const blob = await squareJpeg(f);
      const old = p.photo_path;
      p.photo_path = await api.uploadPhoto(p.id, blob, old);
      paintPhoto(); toast('Photo enregistrée'); if (p.id === state.userId) { state.me.photo_path = p.photo_path; }
    } catch (e) { toast(e.message || 'Photo impossible', true); }
    fileIn.value = '';
  } });
  const photoRow = h('div', { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'lbl' }, 'Photo de profil'), visToggle('photo')),
    h('div', { class: 'profile-head' }, photoBox,
      h('div', { class: 'row' },
        h('label', { class: 'btn sm', for: id('photo') }, icon('camera'), 'Choisir une photo'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
          if (!p.photo_path) return;
          if (!(await confirmBox('Retirer ta photo de profil ?', 'Retirer'))) return;
          try { await api.removePhoto(p.id, p.photo_path); p.photo_path = null; paintPhoto(); toast('Photo retirée'); } catch (e) { toast(e.message, true); } } }, 'Retirer')), fileIn));

  /* ---- identité ---- */
  R.nom = h('input', { type: 'text', id: id('nom'), maxlength: 80, required: true, autocomplete: 'family-name', value: p.nom || '' });
  R.prenoms = h('input', { type: 'text', id: id('prenoms'), maxlength: 120, required: true, autocomplete: 'given-name', value: p.prenoms || '' });
  R.birth = h('input', { type: 'date', id: id('birth'), max: new Date().toISOString().slice(0, 10), min: '1900-01-01', value: p.birth_date || '' });
  const dl = h('datalist', { id: id('nat-list') }, NATIONALITIES.map((x) => h('option', { value: x })));
  R.nat = h('input', { type: 'text', id: id('nat'), list: id('nat-list'), maxlength: 60, value: p.nationality || '', placeholder: 'Ex. Burkinabè' });
  R.res = h('select', { id: id('res') }, h('option', { value: '' }, '— Choisir —'), COUNTRIES.map((c) => h('option', { value: c.name }, c.name)), h('option', { value: 'Autre' }, 'Autre pays'));
  R.res.value = p.residence_country || '';

  /* ---- contacts ---- */
  const contact = (n_) => {
    const dial = h('select', { id: id(`d${n_}`), 'aria-label': `Indicatif du contact ${n_}` }, h('option', { value: '' }, 'Indicatif'),
      COUNTRIES.map((c) => h('option', { value: c.dial + '|' + c.name }, `${c.name} (${c.dial})`)));
    const cur = p[`contact${n_}_dial`];
    if (cur) { const o = [...dial.options].find((x) => x.value.startsWith(cur + '|')); if (o) dial.value = o.value; }
    const num = h('input', { type: 'tel', inputmode: 'numeric', id: id(`n${n_}`), maxlength: 20, placeholder: 'Numéro (sans l\'indicatif)', autocomplete: 'tel-national', value: p[`contact${n_}_number`] || '' });
    const wa = h('input', { type: 'checkbox', id: id(`w${n_}`), checked: !!p[`contact${n_}_whatsapp`] });
    R[`c${n_}`] = { dial, num, wa };
    return h('div', { class: 'field' }, h('label', { for: id(`n${n_}`) }, `Contact ${n_}${n_ === 2 ? ' (facultatif)' : ''}`),
      h('div', { class: 'phone' }, dial, num), h('label', { class: 'check' }, wa, 'Ce numéro est sur WhatsApp'));
  };
  const contactsBlock = h('div', { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'lbl' }, 'Contacts (2 maximum)'), visToggle('contacts')),
    h('span', { class: 'hint' }, 'L\'indicatif du pays est obligatoire avec chaque numéro.'), contact(1), contact(2));

  /* ---- profession ---- */
  const pt = p.profession_type || 'sans';
  const jobSel = h('select', { id: id('job') }, h('option', { value: '' }, '— Choisir un métier —'), JOBS.map((j) => h('option', { value: j }, j)), h('option', { value: '__autre' }, 'Autre (je précise)'));
  const jobFree = h('input', { type: 'text', id: id('jobfree'), maxlength: 100, placeholder: 'Précise ta profession' });
  const known = JOBS.includes(p.profession);
  if (pt === 'emploi') { if (known) jobSel.value = p.profession; else if (p.profession) { jobSel.value = '__autre'; jobFree.value = p.profession; } }
  const jobBox = h('div', { class: 'stack' }, jobSel, jobFree);
  const radios = [['etudiant', 'Étudiant(e)'], ['emploi', 'J\'exerce un métier'], ['sans', 'Je ne travaille pas encore']].map(([v, l]) =>
    h('label', { class: 'check' }, h('input', { type: 'radio', name: id('pt'), value: v, checked: pt === v }), l));
  const syncJob = () => { const v = radios.map((r) => r.firstChild).find((i) => i.checked).value; jobBox.hidden = v !== 'emploi'; jobFree.hidden = jobSel.value !== '__autre'; };
  radios.forEach((r) => r.firstChild.addEventListener('change', syncJob)); jobSel.addEventListener('change', syncJob); syncJob();
  R.pt = radios;

  /* ---- études ---- */
  R.etudes = h('input', { type: 'text', id: id('etudes'), maxlength: 200, value: p.etudes || '', placeholder: 'Ex. Licence en droit, 2e année' });
  R.etudesNone = h('input', { type: 'checkbox', id: id('en'), checked: !!p.etudes_none });
  const syncEt = () => { R.etudes.disabled = R.etudesNone.checked; };
  R.etudesNone.addEventListener('change', syncEt); syncEt();

  /* ---- foi ---- */
  const ba = [['oui', 'Oui'], ['non', 'Pas encore']].map(([v, l]) => h('label', { class: 'check' }, h('input', { type: 'radio', name: id('ba'), value: v, checked: p.born_again === v }), l));
  R.ba = ba;
  R.min = h('input', { type: 'text', id: id('min'), maxlength: 200, value: p.ministere || '', placeholder: 'Ex. Enseignant, Prophète…' });
  R.svc = h('input', { type: 'text', id: id('svc'), maxlength: 200, value: p.service_eglise || '', placeholder: 'Ex. Adoration, accueil…' });
  R.soc = h('input', { type: 'text', id: id('soc'), maxlength: 300, value: p.service_societe || '', placeholder: 'Ex. Projet d\'aide aux orphelins' });
  R.about = h('textarea', { id: id('about'), maxlength: 1000, rows: 5, placeholder: 'Quelques mots pour te présenter aux autres…' }, p.about || '');

  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, icon('check'), 'Enregistrer');
  const allBtn = (on) => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { Object.keys(VIS_KEYS).forEach((k) => { vis[k] = on; visBtns[k](); }); } }, on ? 'Tout afficher' : 'Tout masquer');

  const form = h('form', { class: 'form', novalidate: true },
    h('fieldset', null, h('legend', null, 'Identité'),
      photoRow,
      h('div', { class: 'grid2' },
        h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('label', { for: id('nom') }, 'Nom *'), h('span', { class: 'badge-fixed' }, 'Toujours visible')), R.nom),
        h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('label', { for: id('prenoms') }, 'Prénom(s) *'), h('span', { class: 'badge-fixed' }, 'Toujours visible')), R.prenoms)),
      h('div', { class: 'grid2' },
        field('Date de naissance', R.birth, 'birth_date', null, id('birth')),
        field('Nationalité', [R.nat, dl], 'nationality', null, id('nat'))),
      field('Pays de résidence', R.res, 'residence', null, id('res'))),
    h('fieldset', null, h('legend', null, 'Contacts'), contactsBlock),
    h('fieldset', null, h('legend', null, 'Vie professionnelle'),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'lbl' }, 'Profession'), visToggle('profession')), h('div', { class: 'stack' }, radios, jobBox)),
      field('Études', h('div', { class: 'stack' }, R.etudes, h('label', { class: 'check' }, R.etudesNone, 'Je n\'étudie pas encore')), 'etudes', null, id('etudes'))),
    h('fieldset', null, h('legend', null, 'Vie spirituelle'),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'lbl' }, 'Es-tu né(e) de nouveau ? *'), visToggle('born_again')), h('div', { class: 'row' }, ba)),
      field('Ministère', R.min, 'ministere', 'Laissé vide : « Enfant de Dieu » s\'affiche si tu es né(e) de nouveau, « (à venir) » sinon.', id('min')),
      field('Service à l\'église', R.svc, 'service_eglise', 'Laissé vide : « Enfant de Dieu » s\'affiche si tu es né(e) de nouveau.', id('svc')),
      field('Service ou projet dans la société', R.soc, 'service_societe', null, id('soc')),
      field('Un mot sur toi', R.about, 'about', null, id('about'))),
    h('div', { class: 'card stack' }, h('strong', null, 'Ce que les autres membres peuvent voir'),
      h('p', { class: 'muted small' }, 'Utilise les boutons « Visible / Masqué » à côté de chaque information. Ton nom et tes prénoms restent toujours visibles.'),
      h('div', { class: 'row' }, allBtn(true), allBtn(false))),
    err, h('div', { class: 'row end' }, save));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); err.textContent = '';
    const nom = R.nom.value.trim(), prenoms = R.prenoms.value.trim();
    if (!nom || !prenoms) { err.textContent = 'Le nom et le(s) prénom(s) sont obligatoires.'; return; }
    const out = {};
    for (const n_ of [1, 2]) {
      const { dial, num, wa } = R[`c${n_}`]; const digits = num.value.replace(/[\s.\-()]/g, '');
      if (!digits && !dial.value) { out[`contact${n_}_dial`] = null; out[`contact${n_}_number`] = null; out[`contact${n_}_whatsapp`] = false; continue; }
      if (!dial.value) { err.textContent = `Contact ${n_} : choisis l'indicatif du pays.`; return; }
      if (!/^\d{6,14}$/.test(digits)) { err.textContent = `Contact ${n_} : numéro invalide (chiffres uniquement, 6 à 14).`; return; }
      out[`contact${n_}_dial`] = dial.value.split('|')[0]; out[`contact${n_}_number`] = digits; out[`contact${n_}_whatsapp`] = wa.checked;
    }
    const type = R.pt.map((r) => r.firstChild).find((i) => i.checked).value;
    let profession = null;
    if (type === 'emploi') {
      profession = jobSel.value === '__autre' ? jobFree.value.trim() : jobSel.value;
      if (!profession) { err.textContent = 'Choisis ou précise ta profession.'; return; }
    }
    const bd = R.birth.value || null;
    if (bd && (bd < '1900-01-01' || bd > new Date().toISOString().slice(0, 10))) { err.textContent = 'Date de naissance invalide.'; return; }
    const baSel = R.ba.map((r) => r.firstChild).find((i) => i.checked);
    if (!baSel) { err.textContent = 'Indique si tu es né(e) de nouveau : cette information est obligatoire.'; return; }
    const patch = { nom, prenoms, birth_date: bd, nationality: R.nat.value.trim() || null, residence_country: R.res.value || null,
      ...out, profession_type: type, profession,
      etudes_none: R.etudesNone.checked, etudes: R.etudesNone.checked ? null : (R.etudes.value.trim() || null),
      born_again: baSel ? baSel.value : null,
      ministere: R.min.value.trim() || null, service_eglise: R.svc.value.trim() || null, service_societe: R.soc.value.trim() || null,
      about: R.about.value.trim() || null, visibility: vis };
    try {
      const saved = await busy(save, () => api.updateProfile(p.id, patch));
      Object.assign(p, saved); toast('Profil enregistré'); onSaved && onSaved(saved);
    } catch (e) { err.textContent = e.message; }
  });
  return form;
}

export async function profileView(ctx) {
  const me = await api.getProfile(state.userId);
  state.me = me;
  return h('div', { class: 'stack lg' },
    pageHead('Mon profil', 'Tu peux modifier tes informations à tout moment.'),
    profileForm(me, { onSaved: (s) => { state.me = s; ctx.refreshShell && ctx.refreshShell(); } }));
}
