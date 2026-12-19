import { LOCALE } from '../i18n.js';
import { loading, errorBox, h, icon, toast, busy, empty, fullName, norm, fmtShort, openModal, safeUrl, debounce, confirmBox } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { PERMS, PERM_GROUPS, MEMBER_SORTS, memberSorter, joinedLabel, listName } from '../data.js';
import { reportsPanel } from './reports.js';
import { avatar, pageHead, groupAvatar } from '../ui.js';
import { profileForm } from './profile.js';
import { staffPanel } from './staff.js';
import { exportPanel, exportAuditPanel } from './export.js';
import { freeSpaceCard } from './free-space.js';

const STATUS = { pending: ['En attente', 'gold'], approved: ['Approuvé', 'ok'], rejected: ['Refusé', 'warn'] };
const permLabel = Object.fromEntries(PERMS);
// Résumé des droits d'un administrateur, rangé par catégorie
const permSummary = (pm) => {
  const out = PERM_GROUPS.map(([name, keys]) => [name, keys.filter((k) => pm[k])]).filter(([, ks]) => ks.length)
    .map(([name, ks]) => h('span', { class: 'pill', title: ks.map((k) => permLabel[k]).join('\n') }, `${name} · ${ks.length}`));
  return out.length ? out : [h('span', { class: 'pill' }, 'Aucun droit accordé')];
};

/** Fenêtre d'un membre : accès (selon tes droits) et, si tu en as le droit, toutes ses informations. */
export async function openMemberEditor(id, onDone) {
  const p = await api.getProfile(id);
  if (!p) { toast('Membre introuvable', true); return; }
  await api.signedUrls([p.photo_path]);
  const self = id === state.userId, sup = !!state.me.is_super;
  const blocks = [];

  if (p.is_super) {
    blocks.push(h('div', { class: 'card' }, h('span', { class: 'pill gold' }, icon('shield'), 'Fondateur'), h('p', { class: 'hint' }, 'Son rôle et ses droits ne peuvent pas être modifiés.')));
  } else if (sup && !self) {
    const role = h('select', { id: 'ad-role' }, h('option', { value: 'member' }, 'Membre'), h('option', { value: 'admin' }, 'Administrateur'));
    role.value = p.role;
    const status = h('select', { id: 'ad-status' }, ['approved', 'pending', 'rejected'].map((s) => h('option', { value: s }, STATUS[s][0])));
    status.value = p.status;
    const perms = PERMS.map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: k, checked: !!(p.permissions || {})[k] }), l));
    const byKey = Object.fromEntries(perms.map((l) => [l.firstChild.value, l]));
    const cats = PERM_GROUPS.map(([name, keys]) => {
      const items = keys.map((k) => byKey[k]).filter(Boolean);
      const count = h('span', { class: 'pc-count' });
      const upd = () => { const n = items.filter((l) => l.firstChild.checked).length; count.textContent = `${n} / ${items.length}`; count.classList.toggle('on', n > 0); };
      const toggleAll = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { const on = !items.every((l) => l.firstChild.checked); items.forEach((l) => { l.firstChild.checked = on; }); upd(); } }, 'Tout cocher ou décocher');
      items.forEach((l) => l.firstChild.addEventListener('change', upd)); upd();
      const d = h('details', { class: 'perm-cat' }, h('summary', null, h('span', { class: 'grow' }, name), count), h('div', { class: 'perm-items' }, items, toggleAll));
      d._upd = upd;
      return d;
    });
    const refreshCounts = () => cats.forEach((d) => d._upd());
    const permBox = h('fieldset', null, h('legend', null, 'Ce que cet administrateur peut faire'),
      h('p', { class: 'hint' }, 'Touche une catégorie pour voir ses autorisations et les cocher.'), cats,
      h('p', { class: 'hint' }, 'Sans case cochée, il n\'a aucun pouvoir particulier.'));
    const all = h('div', { class: 'row' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => { perms.forEach((l) => { l.firstChild.checked = true; }); refreshCounts(); } }, 'Tout cocher'),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { perms.forEach((l) => { l.firstChild.checked = false; }); refreshCounts(); } }, 'Tout décocher'));
    permBox.insertBefore(all, permBox.children[1]);
    const sync = () => { permBox.hidden = role.value !== 'admin'; }; role.addEventListener('change', sync); sync();
    const btn = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(btn, async () => {
      const permissions = role.value === 'admin' ? Object.fromEntries(perms.map((l) => l.firstChild).map((i) => [i.value, i.checked])) : {};
      try { await api.updateProfile(id, { role: role.value, status: status.value, permissions }); toast('Accès mis à jour'); onDone && onDone(); } catch (e) { toast(e.message, true); }
    }) }, 'Enregistrer l\'accès');
    blocks.push(h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('strong', null, 'Accès à l\'application'), h('span', { class: 'muted small' }, p.email || '')),
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'ad-role' }, 'Rôle'), role), h('div', { class: 'field' }, h('label', { for: 'ad-status' }, 'Statut'), status)),
      permBox, h('div', { class: 'row end' }, btn)));
  } else if (can('members_approve') && !self && p.role === 'member') {
    const status = h('select', { id: 'ad-status' }, ['approved', 'pending', 'rejected'].map((s) => h('option', { value: s }, STATUS[s][0])));
    status.value = p.status;
    const btn = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(btn, async () => {
      try { await api.setMemberStatus(id, status.value); toast('Statut mis à jour'); onDone && onDone(); } catch (e) { toast(e.message, true); } }) }, 'Appliquer');
    blocks.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', null, 'Statut'), h('span', { class: 'muted small' }, p.email || '')),
      h('div', { class: 'field' }, h('label', { for: 'ad-status' }, 'Statut du compte'), status), h('div', { class: 'row end' }, btn)));
  }
  if (can('members_edit')) blocks.push(profileForm(p, { onSaved: () => { onDone && onDone(); } }));
  else blocks.push(h('p', { class: 'hint' }, 'Tu peux gérer l\'accès de ce membre, mais pas modifier ses informations personnelles.'));
  openModal(fullName(p) || 'Membre', h('div', { class: 'stack lg' }, blocks), { wide: true });
}

export async function adminView(ctx) {
  if (!state.me || state.me.role !== 'admin' || state.me.status !== 'approved') { location.hash = '#/accueil'; return h('div'); }
  const sup = !!state.me.is_super;
  if (ctx.refreshCounters) ctx.refreshCounters();
  const needProfiles = can('members_approve') || can('members_edit');
  const [profiles, settings] = await Promise.all([needProfiles ? api.listProfiles() : Promise.resolve([]), can('settings') ? api.loadSettings() : Promise.resolve(state.settings)]);
  await api.signedUrls(profiles.map((x) => x.photo_path));
  const pending = profiles.filter((x) => x.status === 'pending');
  const panel = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'tabs wrap', role: 'tablist' });
  const refresh = () => ctx.rerender();

  const decide = async (x, status) => {
    if (status === 'rejected' && !(await confirmBox(`Refuser l'inscription de ${fullName(x)} ?`, 'Refuser'))) return;
    try { await api.setMemberStatus(x.id, status); toast(status === 'approved' ? `${fullName(x)} est approuvé(e)` : 'Inscription refusée'); refresh(); } catch (e) { toast(e.message, true); }
  };
  const requests = () => pending.length ? h('div', { class: 'stack' }, pending.map((x) => h('div', { class: 'card row between' },
    h('div', { class: 'row grow' }, avatar(x), h('div', { class: 'grow' }, h('strong', null, fullName(x) || '(sans nom)'), h('div', { class: 'muted small' }, `${x.email || ''} · inscrit le ${fmtShort(x.created_at)}`))),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary sm', type: 'button', onclick: () => decide(x, 'approved') }, icon('check'), 'Approuver'),
      h('button', { class: 'btn sm danger', type: 'button', onclick: () => decide(x, 'rejected') }, icon('x'), 'Refuser'))))) : empty('Aucune inscription en attente.');

  const members = () => {
    let q = '', st = 'all', so = 'nom';
    const list = h('div', { class: 'stack' });
    const sortSel = h('select', { 'aria-label': 'Trier par' }, MEMBER_SORTS.map(([v, l]) => h('option', { value: v }, l)));
    sortSel.addEventListener('change', () => { so = sortSel.value; draw(); });
    const search = h('input', { type: 'search', placeholder: 'Rechercher…', 'aria-label': 'Rechercher un membre' });
    const sel = h('select', { 'aria-label': 'Filtrer par statut' }, [['all', 'Tous'], ['approved', 'Approuvés'], ['pending', 'En attente'], ['rejected', 'Refusés']].map(([v, l]) => h('option', { value: v }, l)));
    const draw = () => {
      const nq = norm(q);
      const shown = profiles.filter((x) => (st === 'all' || x.status === st) && (!nq || norm(`${x.prenoms} ${x.nom} ${x.email}`).includes(nq))).sort(memberSorter[so]);
      list.replaceChildren(...(shown.length ? shown.map((x) => h('button', { type: 'button', class: 'person', onclick: () => openMemberEditor(x.id, refresh) },
        avatar(x), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, listName(x, so) || '(sans nom)'), h('div', { class: 'sub' }, x.email || ''), (so === 'recent' || so === 'ancien') ? h('div', { class: 'sub' }, joinedLabel(x.created_at, LOCALE)) : null),
        h('div', { class: 'pills' }, x.is_super ? h('span', { class: 'pill gold' }, 'Fondateur') : x.role === 'admin' ? h('span', { class: 'pill gold' }, 'Admin') : null, h('span', { class: 'pill ' + STATUS[x.status][1] }, STATUS[x.status][0])))) : [empty('Aucun résultat.')]));
    };
    search.addEventListener('input', debounce(() => { q = search.value; draw(); }, 150)); sel.addEventListener('change', () => { st = sel.value; draw(); });
    draw();
    return h('div', { class: 'stack' }, h('div', { class: 'toolbar' }, search, sel, sortSel), list);
  };

  const admins = () => {
    const adm = profiles.filter((x) => x.role === 'admin' && x.status === 'approved');
    const cand = profiles.filter((x) => x.role === 'member' && x.status === 'approved');
    const pick = h('select', { id: 'ad-new', 'aria-label': 'Choisir un membre à nommer administrateur' }, h('option', { value: '' }, '— Choisir un membre —'), cand.map((x) => h('option', { value: x.id }, fullName(x))));
    const add = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (!pick.value) return;
      const x = cand.find((c) => c.id === pick.value);
      if (!(await confirmBox(`Nommer ${fullName(x)} administrateur ? Il n'aura aucun pouvoir tant que tu ne coches pas ses droits.`, 'Nommer'))) return;
      try { await api.updateProfile(x.id, { role: 'admin', permissions: {} }); toast('Administrateur nommé : choisis maintenant ses droits'); await openMemberEditor(x.id, refresh); } catch (e) { toast(e.message, true); }
    } }, icon('plus'), 'Nommer');
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Toi seul, fondateur, décides de ce que chaque administrateur peut faire.'),
      h('div', { class: 'card row' }, h('div', { class: 'grow' }, pick), add),
      adm.map((x) => h('button', { type: 'button', class: 'person', onclick: () => openMemberEditor(x.id, refresh) }, avatar(x),
        h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(x)),
          h('div', { class: 'pills' }, x.is_super ? h('span', { class: 'pill gold' }, 'Fondateur : tous les droits')
            : permSummary(x.permissions || {}))))));
  };

  const settingsPanel = () => {
    const wa = h('input', { type: 'url', id: 'st-wa', value: settings.whatsapp_link || '', placeholder: 'https://chat.whatsapp.com/…' });
    const meet = h('input', { type: 'url', id: 'st-meet', value: settings.weekly_meet_link || '', placeholder: 'https://meet.google.com/…' });
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer');
    const f = h('form', { class: 'card form', novalidate: true },
      h('div', { class: 'field' }, h('label', { for: 'st-wa' }, 'Lien du groupe WhatsApp'), wa, h('span', { class: 'hint' }, 'Visible seulement par les membres approuvés. Il ne figure pas dans le code public.')),
      h('div', { class: 'field' }, h('label', { for: 'st-meet' }, 'Lien Meet de la réunion hebdomadaire'), meet, h('span', { class: 'hint' }, 'Le lien habituel du samedi soir. Les réunions spéciales ont chacune leur propre lien.')),
      err, h('div', { class: 'row end' }, save));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault(); err.textContent = '';
      const w = wa.value.trim(), m = meet.value.trim();
      if (w && !safeUrl(w, 'https://chat.whatsapp.com/')) { err.textContent = 'Le lien WhatsApp doit commencer par https://chat.whatsapp.com/'; return; }
      if (m && !safeUrl(m)) { err.textContent = 'Le lien Meet doit commencer par https://'; return; }
      try { await busy(save, async () => { await api.saveSetting('whatsapp_link', w); await api.saveSetting('weekly_meet_link', m); }); state.settings = { ...settings, whatsapp_link: w, weekly_meet_link: m }; toast('Réglages enregistrés'); }
      catch (e) { err.textContent = e.message; }
    });
    return f;
  };

  const groupReqPanel = async () => {
    const list = await api.groupRequests();
    const pend = list.filter((r) => r.status === 'pending');
    const card = (r) => {
      const reply = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Message pour le demandeur (facultatif)', 'aria-label': 'Réponse' });
      const decide = async (okay, btn) => { if (!okay && !(await confirmBox('Refuser cette demande de groupe ?', 'Refuser'))) return; return busy(btn, async () => { try { await api.decideGroupRequest(r.id, okay, reply.value); toast(okay ? 'Groupe créé, le demandeur est prévenu' : 'Demande refusée, le demandeur est prévenu'); show(); } catch (e) { toast(e.message, true); } }); };
      const yes = h('button', { class: 'btn primary sm', type: 'button', onclick: () => decide(true, yes) }, icon('check'), 'Accepter et créer');
      const no = h('button', { class: 'btn ghost sm danger', type: 'button', onclick: () => decide(false, no) }, icon('x'), 'Refuser');
      return h('article', { class: 'card stack sm' },
        h('div', { class: 'row between' }, h('strong', null, `« ${r.name} »`), h('span', { class: 'muted small' }, fmtShort(r.created_at))),
        h('div', { class: 'small' }, h('b', null, `${r.prenoms} ${r.nom}`), ` · ${r.ministere}`),
        r.description ? h('p', { class: 'small' }, r.description) : null,
        h('blockquote', { class: 'req-why' }, r.motivation),
        r.invitees && r.invitees.length ? h('div', { class: 'muted small' }, `${r.invitees.length} personne${r.invitees.length > 1 ? 's' : ''} à inviter`) : null,
        r.status === 'pending' ? h('div', { class: 'stack sm' }, reply, h('div', { class: 'row end' }, no, yes))
          : h('div', { class: 'muted small' }, r.status === 'approved' ? 'Acceptée' : 'Refusée', r.reply ? ` · « ${r.reply} »` : ''));
    };
    const all = await api.adminGroups().catch(() => []);
    const removeGroup = (g) => {
      const why = h('textarea', { rows: 3, maxlength: 500, placeholder: 'Motif (les membres le recevront)', 'aria-label': 'Motif de la suppression' });
      const err = h('p', { class: 'err', role: 'alert' });
      const go = h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        err.textContent = '';
        if (why.value.trim().length < 5) { err.textContent = 'Indique le motif de la suppression.'; return; }
        if (!(await confirmBox(`Supprimer définitivement le groupe « ${g.name} » et tous ses messages ? Les ${g.members} membre(s) seront prévenus avec le motif.`, 'Supprimer'))) return;
        busy(go, async () => { try { await api.adminDeleteGroup(g.id, why.value); close(); toast('Groupe supprimé, les membres sont prévenus'); show(); } catch (e) { err.textContent = e.message; } });
      } }, icon('trash'), 'Supprimer le groupe');
      const close = openModal('Supprimer un groupe (force majeure)', h('div', { class: 'stack' },
        h('p', null, h('strong', null, `« ${g.name} »`), ` · créé par ${g.owner || 'un membre'} · ${g.members} membre${g.members > 1 ? 's' : ''}`),
        h('p', { class: 'muted small' }, 'À utiliser seulement en cas de force majeure. Le groupe, ses messages et ses fichiers seront effacés pour tous ses membres.'),
        why, err, h('div', { class: 'row end' }, go)));
    };
    const groupCard = (g) => h('article', { class: 'ag-card' + (g.warn_at ? ' warned' : '') },
      h('header', { class: 'ag-head' }, groupAvatar(g.name),
        h('div', { class: 'ag-title' }, h('strong', { class: 'ag-name' }, g.name),
          h('span', { class: 'ag-sub' }, `${g.members} membre${g.members > 1 ? 's' : ''} · créé par ${g.owner || 'un membre'}`)),
        h('span', { class: 'ag-lock', title: 'Confidentiel : accès sur invitation' }, icon('lock'))),
      g.warn_at ? h('div', { class: 'alert-danger' }, h('strong', null, icon('shield'), ' Alerte de suppression envoyée'),
        h('span', null, `Le ${fmtShort(g.warn_at)}${g.warn_by ? ' par ' + g.warn_by : ''}. Motif : ${g.warn_reason || ''}`)) : null,
      h('div', { class: 'ag-body' },
        h('div', { class: 'ag-label' }, 'Présentation'),
        h('p', { class: 'ag-desc' }, g.description || h('em', { class: 'muted' }, 'Aucune présentation (groupe créé avant la règle)')),
        g.motivation ? [h('div', { class: 'ag-label' }, 'Motif de la demande'), h('blockquote', { class: 'req-why' }, g.motivation)] : null),
      h('footer', { class: 'ag-foot' },
        h('span', { class: 'ag-meta' }, icon('clock'), ` Créé le ${fmtShort(g.created_at)}${g.last_at ? ' · actif le ' + fmtShort(g.last_at) : ''}${g.i_am_member ? ' · tu en fais partie' : ''}`),
        h('div', { class: 'row wrap ag-actions' }, g.warn_at
          ? [h('button', { class: 'btn sm', type: 'button', onclick: async () => {
              if (!(await confirmBox(`Retirer l'alerte de suppression du groupe « ${g.name} » ? Les membres seront prévenus que le groupe continue.`, 'Retirer l\'alerte'))) return;
              try { await api.adminCancelWarnGroup(g.id); toast('Alerte retirée, les membres sont prévenus'); show(); } catch (e) { toast(e.message, true); }
            } }, icon('check'), 'Retirer l\'alerte'),
            h('button', { class: 'btn sm danger', type: 'button', onclick: () => removeGroup(g) }, icon('trash'), 'Supprimer le groupe')]
          : h('button', { class: 'btn sm ghost danger', type: 'button', onclick: () => warnGroup(g) }, icon('bell'), 'Prévenir : risque de suppression'))));
    const warnGroup = (g) => {
      const why = h('textarea', { rows: 3, maxlength: 500, placeholder: 'Pourquoi ce groupe risque d\'être supprimé ? (les membres le liront)', 'aria-label': 'Motif de l\'alerte' });
      const err = h('p', { class: 'err', role: 'alert' });
      const go = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        err.textContent = '';
        if (why.value.trim().length < 5) { err.textContent = 'Indique le motif de l\'alerte.'; return; }
        if (!(await confirmBox(`Prévenir le créateur et les ${g.members} membre(s) du groupe « ${g.name} » qu'il risque d'être supprimé ?`, 'Prévenir'))) return;
        busy(go, async () => { try { await api.adminWarnGroup(g.id, why.value); close(); toast('Alerte envoyée au groupe'); show(); } catch (e) { err.textContent = e.message; } });
      } }, icon('bell'), 'Envoyer l\'alerte');
      const close = openModal('Prévenir le groupe', h('div', { class: 'stack' },
        h('p', null, h('strong', null, `« ${g.name} »`), ` · créé par ${g.owner || 'un membre'}`),
        h('p', { class: 'muted small' }, 'Première étape avant toute suppression : le créateur et les membres reçoivent une notification avec ton motif, et voient l\'alerte dans le groupe. Tu pourras ensuite retirer l\'alerte ou supprimer le groupe.'),
        why, err, h('div', { class: 'row end' }, go)));
    };
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Les membres demandent la création d\'un groupe. Accepte pour créer le groupe, ou refuse avec un message.'),
      pend.length ? h('div', { class: 'stack' }, pend.map(card)) : empty('Aucune demande en attente.'),
      list.length > pend.length ? h('details', null, h('summary', null, 'Demandes déjà traitées'), h('div', { class: 'stack' }, list.filter((r) => r.status !== 'pending').map(card))) : null,
      h('div', { class: 'section-label' }, `Tous les groupes (${all.length})`),
      h('p', { class: 'muted small' }, 'Les groupes restent confidentiels : tu vois leur présentation, pas leurs messages ni leurs membres. Pour y entrer, il faut être invité par un responsable du groupe.'),
      all.length ? h('div', { class: 'ag-grid' }, all.map(groupCard)) : empty('Aucun groupe pour l\'instant.'));
  };

  const defs = [];
  if (can('members_approve')) defs.push(['req', `Inscriptions${pending.length ? ` (${pending.length})` : ''}`, requests]);
  if (needProfiles) defs.push(['members', `Membres (${profiles.filter((x) => x.status === 'approved').length})`, members]);
  if (sup) defs.push(['admins', 'Administrateurs', admins]);
  if (can('settings')) defs.push(['settings', 'Réglages', settingsPanel]);
  if (sup || can('assistance') || can('messages') || can('assistance_manage')) defs.push(['assist', `Assistance${state.counters.staff_waiting ? ` (${state.counters.staff_waiting})` : ''}`, null, staffPanel]);
  if (can('groups')) defs.push(['groups', `Groupes${state.counters.group_requests ? ` (${state.counters.group_requests})` : ''}`, null, groupReqPanel]);
  if (can('moderation')) defs.push(['reports', `Signalements${state.counters.reports ? ` (${state.counters.reports})` : ''}`, null, reportsPanel]);
  if (can('export')) defs.push(['export', 'Export', null, exportPanel]);
  if (sup) defs.push(['audit', 'Journal des exports', null, exportAuditPanel]);
  if (sup) defs.push(['space', 'Espace utilisé', null, spacePanel]);
  let tab = (defs.find((d) => d[0] === 'req' && pending.length) || defs[0] || [])[0];
  const show = async () => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === tab)));
    const d = defs.find((x) => x[0] === tab), mine = tab;
    if (d[2]) { panel.replaceChildren(d[2]()); return; }
    panel.replaceChildren(loading());
    try { const node = await d[3](ctx); if (mine === tab) panel.replaceChildren(node); } catch (e) { if (mine === tab) panel.replaceChildren(errorBox(e)); }
  };
  defs.forEach(([k, l]) => tabs.append(h('button', { type: 'button', role: 'tab', dataset: { k }, onclick: () => { tab = k; show(); } }, l)));
  if (!defs.length) panel.append(empty('Le fondateur ne t\'a pas encore accordé de droit particulier.')); else show();
  return h('div', { class: 'stack lg' }, pageHead('Administration', 'Gestion de l\'École selon tes droits.'), defs.length ? tabs : null, panel);
}

/* Espace utilisé : base de données et fichiers, comparés aux limites de l'offre gratuite Supabase. */
const BUCKET_LABEL = { chat: 'Discussions, assistance, dons', content: 'Annonces, notifications, enseignements, louange', library: 'Posts et documents', avatars: 'Photos de profil', site: 'Affiche des dons' };
const fmtBytes = (n) => !n ? '0 Mo' : n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} Go` : n >= 1048576 ? `${(n / 1048576).toFixed(n >= 104857600 ? 0 : 1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`;
function historyCard(hist, LIM_DB, LIM_FILES) {
  const first = hist[0], last = hist[hist.length - 1];
  let trend = 'Le relevé est fait chaque heure. La courbe se remplira au fil des jours.';
  if (hist.length >= 2) {
    const days = Math.max(1, (new Date(last.day) - new Date(first.day)) / 864e5);
    const perDay = (last.files - first.files) / days, perDayDb = (last.db - first.db) / days;
    const left = (lim, used, pd) => pd > 0 ? Math.floor((lim - used) / pd) : null;
    const lf = left(LIM_FILES, last.files, perDay), ld = left(LIM_DB, last.db, perDayDb);
    const soon = [lf, ld].filter((v) => v !== null);
    trend = `Depuis le ${new Date(first.day + 'T12:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })} : fichiers ${perDay >= 0 ? '+' : ''}${fmtBytes(Math.abs(perDay * 30))} par mois environ.`
      + (soon.length ? ` À ce rythme, la limite serait atteinte dans ${Math.min(...soon) > 730 ? 'plus de 2 ans' : `environ ${Math.min(...soon)} jours`}.` : ' Pas de hausse pour l\'instant.');
  }
  return h('div', { class: 'card stack sm' },
    h('div', { class: 'row between' }, h('strong', null, 'Évolution sur 3 mois'),
      h('span', { class: 'st-legend small' }, h('span', { class: 'st-dot db' }), 'Base ', h('span', { class: 'st-dot f' }), 'Fichiers')),
    hist.length ? storageChart(hist, LIM_DB, LIM_FILES) : null,
    h('p', { class: 'muted small' }, trend));
}

function alertCard(alert) {
  const on = h('input', { type: 'checkbox', role: 'switch', checked: alert.enabled !== false });
  const sel = h('select', { 'aria-label': 'Seuil d\'alerte' }, [50, 60, 70, 80, 90].map((v) => h('option', { value: v, selected: Number(alert.threshold) === v }, `${v} %`)));
  const save = async () => { on.disabled = sel.disabled = true;
    try { await api.setStorageAlert(on.checked, Number(sel.value)); toast(on.checked ? `Alerte activée à ${sel.value} %` : 'Alertes de stockage désactivées'); } catch (e) { toast(e.message, true); }
    on.disabled = sel.disabled = false; sel.closest('.st-thr').hidden = !on.checked; };
  on.addEventListener('change', save); sel.addEventListener('change', save);
  const thr = h('label', { class: 'row st-thr' }, h('span', { class: 'grow' }, 'Me prévenir quand l\'espace atteint'), sel);
  thr.hidden = !on.checked;
  return h('div', { class: 'card stack sm receipts' },
    h('label', { class: 'switch-row' }, h('span', { class: 'grow' }, h('strong', null, 'Alertes de stockage'),
      h('span', { class: 'muted small block' }, 'Une notification sur ton téléphone quand la base ou les fichiers dépassent le seuil, puis à chaque palier de 5 %.')), on),
    thr);
}

/* Courbe de l'évolution (en % de la limite) : base en indigo, fichiers en orange. */
function storageChart(hist, LIM_DB, LIM_FILES) {
  const NS = 'http://www.w3.org/2000/svg', W = 320, H = 140, P = { l: 30, r: 8, t: 10, b: 22 };
  const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'st-chart', role: 'img', 'aria-label': 'Évolution du stockage' });
  const pts = hist.map((r) => ({ d: r.day, db: (r.db / LIM_DB) * 100, f: (r.files / LIM_FILES) * 100 }));
  const max = Math.max(10, Math.ceil(Math.max(...pts.map((p) => Math.max(p.db, p.f))) / 10) * 10 + 10);
  const x = (i) => P.l + (pts.length < 2 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (pts.length - 1));
  const y = (v) => H - P.b - (Math.min(v, max) / max) * (H - P.t - P.b);
  for (let g = 0; g <= max; g += max / 2) {
    svg.append(el('line', { x1: P.l, x2: W - P.r, y1: y(g), y2: y(g), class: 'st-grid' }));
    const t = el('text', { x: P.l - 4, y: y(g) + 3, class: 'st-lab', 'text-anchor': 'end' }); t.textContent = `${Math.round(g)} %`; svg.append(t);
  }
  const line = (k, cls) => {
    if (pts.length === 1) { svg.append(el('circle', { cx: x(0), cy: y(pts[0][k]), r: 3.5, class: cls })); return; }
    svg.append(el('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' '), class: cls }));
  };
  line('db', 'st-db'); line('f', 'st-f');
  const day = (s) => new Date(s + 'T12:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  [[0, 'start'], [pts.length - 1, 'end']].forEach(([i, anchor]) => { if (i < 0 || (i === 0 && pts.length === 1 && anchor === 'end')) return;
    const t = el('text', { x: x(i), y: H - 6, class: 'st-lab', 'text-anchor': pts.length === 1 ? 'middle' : anchor }); t.textContent = day(pts[i].d); svg.append(t); });
  return svg;
}

async function spacePanel() {
  const [u, hist, alert] = await Promise.all([api.storageUsage(), api.storageHistory(90).catch(() => []), api.storageAlert().catch(() => ({ enabled: true, threshold: 80 }))]);
  const LIM_DB = 500 * 1024 * 1024, LIM_FILES = 1024 * 1024 * 1024;
  const gauge = (label, used, lim, sub) => {
    const pct = Math.min(100, Math.round((used / lim) * 1000) / 10);
    const tone = pct >= 85 ? 'bad' : pct >= 60 ? 'mid' : 'ok';
    return h('div', { class: 'card stack sm' }, h('div', { class: 'row between' }, h('strong', null, label), h('span', { class: 'muted small' }, `${fmtBytes(used)} sur ${fmtBytes(lim)}`)),
      h('progress', { class: 'gauge ' + tone, max: 100, value: pct, 'aria-label': `${label} : ${pct} %` }), h('div', { class: 'muted small' }, `${pct} % utilisé${sub ? ' · ' + sub : ''}`));
  };
  const buckets = Object.entries(u.buckets || {}).sort((a, b) => b[1].bytes - a[1].bytes);
  const high = (u.db_bytes / LIM_DB) > 0.7 || (u.files_bytes / LIM_FILES) > 0.7;
  return h('div', { class: 'stack' },
    gauge('Base de données (textes, messages, comptes)', u.db_bytes || 0, LIM_DB, `${u.members || 0} membres`),
    gauge('Fichiers (photos, vidéos, documents, vocaux)', u.files_bytes || 0, LIM_FILES, `${u.files_count || 0} fichiers`),
    historyCard(hist, LIM_DB, LIM_FILES),
    alertCard(alert),
    freeSpaceCard(),
    buckets.length ? h('div', { class: 'card stack sm' }, h('strong', null, 'Détail des fichiers'),
      ...buckets.map(([k, b]) => h('div', { class: 'row between' }, h('span', null, BUCKET_LABEL[k] || k), h('span', { class: 'muted small' }, `${fmtBytes(b.bytes)} · ${b.count} fichier${b.count > 1 ? 's' : ''}`)))) : null,
    h('p', { class: high ? 'notice-warn' : 'hint' }, high
      ? 'Tu approches de la limite de l\'offre gratuite. Pense à passer à Supabase Pro (environ 25 $ par mois) ou à supprimer d\'anciens fichiers lourds.'
      : 'Limites de l\'offre gratuite Supabase. Les photos sont réduites automatiquement avant l\'envoi ; pour les longues vidéos, préfère un lien YouTube.'));
}
