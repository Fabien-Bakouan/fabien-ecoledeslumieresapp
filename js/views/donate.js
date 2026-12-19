import { shrinkImage } from '../image.js';
import { h, icon, toast, busy, openModal, linkify, slug, fmtDateTime, confirmBox } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead, avatar } from '../ui.js';
import { attachPicker, uploadAll, attachmentsView } from '../attach.js';

export async function donateView(ctx) {
  const [d0, gifts] = await Promise.all([api.getDonation(), api.getGiftReports().catch(() => [])]);
  const d = d0 || { message: '', methods: [], poster_path: null };
  const methods = Array.isArray(d.methods) ? d.methods : [];
  const poster = h('div');
  if (d.poster_path) api.fileUrl('site', d.poster_path).then((u) => poster.replaceChildren(h('img', { class: 'poster', src: u, alt: 'Affiche des modalités pour soutenir l\'œuvre' }))).catch(() => {});
  const copy = async (v, btn) => { try { await navigator.clipboard.writeText(v); toast('Copié'); } catch { toast('Sélectionne le numéro pour le copier', true); } };
  const edit = () => {
    const msg = h('textarea', { id: 'dn-msg', rows: 6, maxlength: 5000 }, d.message || '');
    const rows = h('div', { class: 'stack' });
    const rowEl = (m = {}) => {
      const label = h('input', { 'aria-label': 'Intitulé (ex. Orange Money)', placeholder: 'Intitulé (ex. Orange Money)', maxlength: 80, value: m.label || '' });
      const value = h('input', { 'aria-label': 'Numéro ou coordonnées', placeholder: 'Numéro ou coordonnées', maxlength: 200, value: m.value || '' });
      const r = h('div', { class: 'grid2 row-edit' }, label, value, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Retirer cette ligne', onclick: () => r.remove() }, icon('trash')));
      r.get = () => ({ label: label.value.trim(), value: value.value.trim() });
      return r;
    };
    methods.forEach((m) => rows.append(rowEl(m)));
    let posterPath = d.poster_path, newFile = null;
    const pf = h('input', { type: 'file', id: 'dn-poster', accept: 'image/*', onchange: () => { newFile = pf.files[0] || null; } });
    const rmBox = h('input', { type: 'checkbox', id: 'dn-rm' });
    const rm = h('label', { class: 'check' }, rmBox, 'Retirer l\'affiche actuelle');
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
      err.textContent = '';
      try {
        const ms = [...rows.children].map((r) => r.get()).filter((m) => m.label || m.value);
        if (ms.some((m) => !m.label || !m.value)) { err.textContent = 'Chaque ligne a besoin d\'un intitulé et d\'un numéro.'; return; }
        if (!(await confirmBox('Publier ces modifications de « Soutenir l\'œuvre » ? Tous les membres les verront.', 'Publier'))) return;
        let np = posterPath;
        if (newFile) {
          newFile = await shrinkImage(newFile);
          if (newFile.size > 10 * 1024 * 1024) { err.textContent = 'L\'affiche dépasse 10 Mo.'; return; }
          np = `poster/${crypto.randomUUID()}-${slug(newFile.name)}`; await api.uploadTo('site', np, newFile);
        } else if (d.poster_path && rmBox.checked) np = null;
        await api.saveDonation({ message: msg.value.trim(), methods: ms, poster_path: np });
        if (d.poster_path && np !== d.poster_path) await api.removeFiles('site', [d.poster_path]);
        close(); toast('Section enregistrée'); ctx.rerender();
      } catch (e) { err.textContent = e.message; }
    }) }, 'Enregistrer');
    const close = openModal('Modifier « Soutenir l\'œuvre »', h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'dn-msg' }, 'Texte d\'encouragement'), msg),
      h('div', { class: 'stack' }, h('strong', null, 'Numéros et coordonnées'), rows, h('button', { class: 'btn sm', type: 'button', onclick: () => rows.append(rowEl()) }, icon('plus'), 'Ajouter un numéro')),
      h('div', { class: 'field' }, h('label', { for: 'dn-poster' }, 'Affiche (image)'), pf, d.poster_path ? rm : null),
      h('p', { class: 'hint' }, 'Chaque modification est enregistrée avec le nom de la personne qui l\'a faite ; seul le fondateur peut consulter cet historique.'),
      err, h('div', { class: 'row end' }, save)), { wide: true });
  };
  const history = async () => {
    const rows = await api.donationAudit();
    const names = Object.fromEntries((await api.directory()).map((m) => [m.id, `${m.prenoms} ${m.nom}`]));
    openModal('Historique des modifications', rows.length ? h('div', { class: 'stack' }, rows.map((r) => h('div', { class: 'card small stack' },
      h('strong', null, `${fmtDateTime(r.changed_at)} · ${names[r.changed_by] || 'Inconnu'}`),
      h('div', { class: 'muted' }, 'Avant : ' + ((r.old_data.methods || []).map((m) => `${m.label} ${m.value}`).join(' ; ') || 'aucun numéro')),
      h('div', null, 'Après : ' + ((r.new_data.methods || []).map((m) => `${m.label} ${m.value}`).join(' ; ') || 'aucun numéro'))))) : h('p', { class: 'muted' }, 'Aucune modification.'), { wide: true });
  };
  const acts = [can('donations') ? h('button', { class: 'btn', type: 'button', onclick: edit }, icon('edit'), 'Modifier') : null,
    state.me.is_super ? h('button', { class: 'btn ghost', type: 'button', onclick: history }, icon('clock'), 'Historique') : null].filter(Boolean);
  return h('div', { class: 'stack lg' }, pageHead('Soutenir l\'œuvre', 'Ton don aide l\'École des Lumières à poursuivre sa mission.', ...acts),
    d.message ? h('div', { class: 'card about-text' }, ...linkify(d.message)) : null,
    methods.length ? h('div', { class: 'stack' }, methods.map((m) => h('div', { class: 'card method' }, h('div', null, h('div', { class: 'muted small' }, m.label), h('div', { class: 'num' }, m.value)),
      h('button', { class: 'btn sm', type: 'button', onclick: () => copy(m.value) }, icon('copy'), 'Copier')))) : null,
    poster,
    !d.message && !methods.length && !d.poster_path ? h('p', { class: 'muted' }, 'Les modalités de don seront bientôt publiées.') : null,
    h('p', { class: 'hint' }, 'Vérifie toujours le numéro ici même, dans l\'application, avant d\'envoyer un don : personne ne te demandera de le faire par message privé.'),
    giftSection(ctx, methods, gifts));
}

/* ------------------------------------------------------------------ dons signalés */
const KIND_LABEL = { money: 'Don en argent', other: 'Don d\'une autre nature' };

function giftSection(ctx, methods, gifts) {
  const mine = gifts.filter((g) => g.mine);
  const others = can('gifts') ? gifts.filter((g) => !g.mine || state.me.is_super) : [];
  const fresh = others.filter((g) => g.status === 'new');
  return h('div', { class: 'stack lg' },
    h('section', { class: 'card stack gift-cta' },
      h('div', { class: 'row' }, h('span', { class: 'act-ico t-gold' }, icon('gift')),
        h('div', { class: 'grow' }, h('h3', null, 'Tu as fait un don ?'),
          h('p', { class: 'muted small' }, 'Préviens l\'École : quelques mots, une photo, une capture d\'écran du transfert ou un document. Cela aide l\'administration à vérifier et à te confirmer la réception. C\'est facultatif.'))),
      h('div', null, h('button', { class: 'btn primary', type: 'button', onclick: () => giftForm(ctx, methods) }, icon('send'), 'Prévenir l\'École de mon don'))),
    mine.length ? h('section', { class: 'stack sm' }, h('h2', { class: 'section-title' }, 'Mes dons signalés'), h('div', { class: 'stack' }, mine.map((g) => giftCard(ctx, g, false)))) : null,
    others.length ? h('section', { class: 'stack sm' }, h('h2', { class: 'section-title' }, fresh.length ? `Dons signalés par les membres (${fresh.length} à vérifier)` : 'Dons signalés par les membres'),
      h('div', { class: 'stack' }, others.map((g) => giftCard(ctx, g, true)))) : null);
}

function giftCard(ctx, g, staff) {
  const who = `${g.prenoms || ''} ${g.nom || ''}`.trim();
  const facts = [g.amount ? h('span', { class: 'pill gold xs' }, g.amount) : null, g.method ? h('span', { class: 'pill xs' }, g.method) : null, staff ? h('span', { class: 'pill xs' }, KIND_LABEL[g.kind] || '') : null].filter(Boolean);
  return h('article', { class: 'card stack sm gift' + (g.status === 'new' ? ' new' : '') },
    h('div', { class: 'row' }, staff ? avatar({ id: g.user_id, nom: g.nom, prenoms: g.prenoms, photo_path: g.photo_path }, 'sm') : null,
      h('div', { class: 'grow' }, h('strong', null, staff ? who : KIND_LABEL[g.kind]), h('div', { class: 'muted small' }, fmtDateTime(g.created_at))),
      g.status === 'new' ? h('span', { class: 'pill xs warn' }, 'À vérifier') : h('span', { class: 'pill ok xs' }, icon('check'), ' Reçu')),
    h('div', { class: 'row wrap' }, ...facts),
    g.note ? h('p', { class: 'gift-note' }, g.note) : null,
    attachmentsView(g.attachments, 'chat', { download: true }),
    g.status === 'confirmed' ? h('div', { class: 'gift-reply' }, icon('heart'), h('div', null, h('div', null, g.reply), h('div', { class: 'muted small' }, `${g.confirmed_by_name || 'L\'École'} · ${fmtDateTime(g.confirmed_at)}`))) : null,
    h('div', { class: 'row end wrap' },
      staff && g.status === 'new' ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => thankForm(ctx, g, who) }, icon('heart'), 'Confirmer et remercier') : null,
      staff || g.status === 'new' ? h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
        if (!(await confirmBox('Supprimer ce don signalé ?', 'Supprimer'))) return;
        try { await api.deleteGiftReport(g.id); toast('Supprimé'); ctx.rerender(); ctx.refreshCounters && ctx.refreshCounters(); } catch (e) { toast(e.message, true); }
      } }, icon('trash'), 'Supprimer') : null));
}

function giftForm(ctx, methods) {
  let kind = 'money';
  const seg = h('div', { class: 'tabs' });
  const amount = h('input', { id: 'gf-amount', maxlength: 80, placeholder: 'Ex. 10 000 FCFA' });
  const amountLbl = h('label', { for: 'gf-amount' }, 'Montant (facultatif)');
  const method = h('input', { id: 'gf-method', maxlength: 120, list: 'gf-methods', placeholder: 'Ex. Orange Money' });
  const dl = h('datalist', { id: 'gf-methods' }, methods.map((m) => h('option', { value: m.label })));
  const note = h('textarea', { id: 'gf-note', rows: 4, maxlength: 3000, placeholder: 'Quelques mots : date, nom de l\'expéditeur, référence du transfert, nature du don…' });
  const picker = attachPicker({ big: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const paintSeg = () => {
    seg.replaceChildren(...Object.entries(KIND_LABEL).map(([k, l]) => h('button', { type: 'button', 'aria-selected': String(k === kind), onclick: () => { kind = k; paintSeg(); } }, l)));
    amountLbl.textContent = kind === 'money' ? 'Montant (facultatif)' : 'Ce que tu as donné (facultatif)';
    amount.placeholder = kind === 'money' ? 'Ex. 10 000 FCFA' : 'Ex. 2 sacs de riz, une sono…';
  };
  paintSeg();
  const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
    err.textContent = '';
    try {
      const files = picker.files();
      if (!note.value.trim() && !amount.value.trim() && !files.length) { err.textContent = 'Écris quelques mots ou joins une preuve (photo, capture, document).'; return; }
      const att = files.length ? await uploadAll(`gift/${state.userId}/`, files) : [];
      await api.reportGift({ kind, amount: amount.value.trim(), method: method.value.trim(), note: note.value.trim(), attachments: att });
      close(); toast('Merci ! L\'École a été prévenue 🙏'); ctx.rerender();
    } catch (e) { err.textContent = e.message; }
  }) }, icon('send'), 'Envoyer');
  const close = openModal('Prévenir l\'École de mon don', h('div', { class: 'stack' }, seg,
    h('div', { class: 'field' }, amountLbl, amount),
    h('div', { class: 'field' }, h('label', { for: 'gf-method' }, 'Moyen utilisé (facultatif)'), method, dl),
    h('div', { class: 'field' }, h('label', { for: 'gf-note' }, 'Message'), note),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Preuve : photo, capture d\'écran, PDF… (facultatif)'), picker.node),
    h('p', { class: 'hint' }, 'Seuls le Fondateur et les administrateurs chargés des dons verront ce message.'),
    err, h('div', { class: 'row end' }, send)), { wide: true });
}

function thankForm(ctx, g, who) {
  const first = (g.prenoms || '').split(' ')[0];
  const msg = h('textarea', { id: 'th-msg', rows: 4, maxlength: 2000 }, `Bien-aimé(e) ${first}, nous avons bien reçu ton don. Merci de tout cœur pour ta générosité envers l'œuvre ! Que le Seigneur te bénisse abondamment 🙏`);
  const err = h('p', { class: 'err', role: 'alert' });
  const ok = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(ok, async () => {
    try { await api.confirmGift(g.id, msg.value.trim()); close(); toast(`Remerciement envoyé à ${who}`); ctx.rerender(); ctx.refreshCounters && ctx.refreshCounters(); } catch (e) { err.textContent = e.message; }
  }) }, icon('heart'), 'Confirmer la réception et envoyer');
  const close = openModal('Confirmer et remercier', h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `${who} recevra ce message dans ses notifications (et sur son téléphone si elle ou il les a activées).`),
    h('div', { class: 'field' }, h('label', { for: 'th-msg' }, 'Message de remerciement'), msg), err, h('div', { class: 'row end' }, ok)), { wide: true });
}
