import { loading, errorBox, h, icon, toast, busy, empty, fullName, norm, fmtShort, openModal, safeUrl, debounce, confirmBox } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { PERMS } from '../data.js';
import { reportsPanel } from './reports.js';
import { avatar, pageHead } from '../ui.js';
import { profileForm } from './profile.js';
import { staffPanel } from './staff.js';
import { exportPanel, exportAuditPanel } from './export.js';

const STATUS = { pending: ['En attente', 'gold'], approved: ['Approuvé', 'ok'], rejected: ['Refusé', 'warn'] };
const permLabel = Object.fromEntries(PERMS);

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
    const permBox = h('fieldset', null, h('legend', null, 'Ce que cet administrateur peut faire'), perms,
      h('p', { class: 'hint' }, 'Sans case cochée, il n\'a aucun pouvoir particulier.'));
    const all = h('div', { class: 'row' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => perms.forEach((l) => { l.firstChild.checked = true; }) }, 'Tout cocher'),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => perms.forEach((l) => { l.firstChild.checked = false; }) }, 'Tout décocher'));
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
  const needProfiles = can('members_approve') || can('members_edit');
  const [profiles, settings] = await Promise.all([needProfiles ? api.listProfiles() : Promise.resolve([]), can('settings') ? api.loadSettings() : Promise.resolve(state.settings)]);
  await api.signedUrls(profiles.map((x) => x.photo_path));
  const pending = profiles.filter((x) => x.status === 'pending');
  const panel = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'tabs wrap', role: 'tablist' });
  const refresh = () => ctx.rerender();

  const decide = async (x, status) => {
    try { await api.setMemberStatus(x.id, status); toast(status === 'approved' ? `${fullName(x)} est approuvé(e)` : 'Inscription refusée'); refresh(); } catch (e) { toast(e.message, true); }
  };
  const requests = () => pending.length ? h('div', { class: 'stack' }, pending.map((x) => h('div', { class: 'card row between' },
    h('div', { class: 'row grow' }, avatar(x), h('div', { class: 'grow' }, h('strong', null, fullName(x) || '(sans nom)'), h('div', { class: 'muted small' }, `${x.email || ''} · inscrit le ${fmtShort(x.created_at)}`))),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary sm', type: 'button', onclick: () => decide(x, 'approved') }, icon('check'), 'Approuver'),
      h('button', { class: 'btn sm danger', type: 'button', onclick: () => decide(x, 'rejected') }, icon('x'), 'Refuser'))))) : empty('Aucune inscription en attente.');

  const members = () => {
    let q = '', st = 'all';
    const list = h('div', { class: 'stack' });
    const search = h('input', { type: 'search', placeholder: 'Rechercher…', 'aria-label': 'Rechercher un membre' });
    const sel = h('select', { 'aria-label': 'Filtrer par statut' }, [['all', 'Tous'], ['approved', 'Approuvés'], ['pending', 'En attente'], ['rejected', 'Refusés']].map(([v, l]) => h('option', { value: v }, l)));
    const draw = () => {
      const nq = norm(q);
      const shown = profiles.filter((x) => (st === 'all' || x.status === st) && (!nq || norm(`${x.prenoms} ${x.nom} ${x.email}`).includes(nq)));
      list.replaceChildren(...(shown.length ? shown.map((x) => h('button', { type: 'button', class: 'person', onclick: () => openMemberEditor(x.id, refresh) },
        avatar(x), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(x) || '(sans nom)'), h('div', { class: 'sub' }, x.email || '')),
        h('div', { class: 'pills' }, x.is_super ? h('span', { class: 'pill gold' }, 'Fondateur') : x.role === 'admin' ? h('span', { class: 'pill gold' }, 'Admin') : null, h('span', { class: 'pill ' + STATUS[x.status][1] }, STATUS[x.status][0])))) : [empty('Aucun résultat.')]));
    };
    search.addEventListener('input', debounce(() => { q = search.value; draw(); }, 150)); sel.addEventListener('change', () => { st = sel.value; draw(); });
    draw();
    return h('div', { class: 'stack' }, h('div', { class: 'toolbar' }, search, sel), list);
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
            : (PERMS.filter(([k]) => (x.permissions || {})[k]).map(([k]) => h('span', { class: 'pill' }, permLabel[k]))).concat(PERMS.some(([k]) => (x.permissions || {})[k]) ? [] : [h('span', { class: 'pill' }, 'Aucun droit accordé')]))))));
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
      const decide = (okay, btn) => busy(btn, async () => { try { await api.decideGroupRequest(r.id, okay, reply.value); toast(okay ? 'Groupe créé, le demandeur est prévenu' : 'Demande refusée, le demandeur est prévenu'); show(); } catch (e) { toast(e.message, true); } });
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
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Les membres demandent la création d\'un groupe. Accepte pour créer le groupe, ou refuse avec un message.'),
      pend.length ? h('div', { class: 'stack' }, pend.map(card)) : empty('Aucune demande en attente.'),
      list.length > pend.length ? h('details', null, h('summary', null, 'Demandes déjà traitées'), h('div', { class: 'stack' }, list.filter((r) => r.status !== 'pending').map(card))) : null);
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
async function spacePanel() {
  const u = await api.storageUsage();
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
    buckets.length ? h('div', { class: 'card stack sm' }, h('strong', null, 'Détail des fichiers'),
      ...buckets.map(([k, b]) => h('div', { class: 'row between' }, h('span', null, BUCKET_LABEL[k] || k), h('span', { class: 'muted small' }, `${fmtBytes(b.bytes)} · ${b.count} fichier${b.count > 1 ? 's' : ''}`)))) : null,
    h('p', { class: high ? 'notice-warn' : 'hint' }, high
      ? 'Tu approches de la limite de l\'offre gratuite. Pense à passer à Supabase Pro (environ 25 $ par mois) ou à supprimer d\'anciens fichiers lourds.'
      : 'Limites de l\'offre gratuite Supabase. Les photos sont réduites automatiquement avant l\'envoi ; pour les longues vidéos, préfère un lien YouTube.'));
}
