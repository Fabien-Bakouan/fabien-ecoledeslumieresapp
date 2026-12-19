import { h, icon, toast, confirmBox, empty, fullName, openModal, busy, norm, debounce } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead, chatScreen, groupAvatar } from '../ui.js';
import { chatPanel, messagePreview } from '../chat.js';
import { shortWhen } from './network.js';

/** Mes groupes : petits groupes créés par les membres (discussion, notes vocales, vidéos, fichiers, méditations). */
export async function groupsView(ctx) {
  if (ctx.param) return groupChat(ctx, ctx.param);
  const groups = await api.myGroups();
  const run = async (fn, msg) => { try { await fn(); if (msg) toast(msg); ctx.rerender(); ctx.refreshCounters && ctx.refreshCounters(); } catch (e) { toast(e.message, true); } };
  const invites = groups.filter((g) => g.status === 'invited'), joined = groups.filter((g) => g.status === 'joined');
  return h('div', { class: 'stack lg' },
    pageHead('Mes groupes', 'Crée un petit groupe avec qui tu veux : pour prier, méditer, partager des vidéos, des notes vocales et des fichiers.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => groupForm(null, ctx) }, icon('plus'), 'Créer un groupe'),
      h('a', { class: 'btn', href: '#/commissions' }, icon('layers'), 'Commissions de l\'École')),
    invites.length ? h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, `Invitations (${invites.length})`),
      invites.map((g) => h('div', { class: 'invite-card' }, groupAvatar(g.name),
        h('div', { class: 'grow' }, h('strong', null, g.name), h('div', { class: 'muted small' }, [g.invited_by ? `Invité par ${g.invited_by}` : null, `${g.members} membre${g.members > 1 ? 's' : ''}`].filter(Boolean).join(' · ')), g.description ? h('div', { class: 'small' }, g.description) : null),
        h('div', { class: 'row' }, h('button', { class: 'btn sm primary', type: 'button', onclick: () => run(() => api.respondGroup(g.id, true), 'Bienvenue dans le groupe 🙌') }, icon('check'), 'Rejoindre'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => run(() => api.respondGroup(g.id, false), 'Invitation refusée') }, 'Refuser'))))) : null,
    joined.length ? h('div', { class: 'conv-list' }, joined.map((g) => h('a', { class: 'conv group', href: `#/groupes/${g.id}` }, groupAvatar(g.name),
      h('div', { class: 'conv-mid' },
        h('div', { class: 'conv-top' }, h('span', { class: 'conv-name ell' }, g.name), h('span', { class: 'conv-time' }, shortWhen(g.last ? g.last.at : g.created_at))),
        h('div', { class: 'conv-desc' }, g.last ? [g.last.mine ? 'Toi : ' : g.last.who ? `${g.last.who} : ` : '', messagePreview({ body: g.last.body, att: g.last.att }, 60)] : `${g.members} membre${g.members > 1 ? 's' : ''} · aucun message`)),
      h('div', { class: 'conv-right' }, g.unread ? h('span', { class: 'unread-badge' }, g.unread) : h('span', { class: 'conv-go' }, icon('chevron'))))))
      : !invites.length ? h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-coral' }, icon('users')), h('strong', null, 'Aucun groupe pour l\'instant'),
        h('p', { class: 'muted' }, 'Crée ton premier groupe et invite des frères et sœurs. Les discussions restent privées entre les membres du groupe.'),
        h('button', { class: 'btn primary sm', type: 'button', onclick: () => groupForm(null, ctx) }, icon('plus'), 'Créer un groupe')) : null);
}

/* Sélection de membres avec recherche */
function peoplePicker(dir, exclude = new Set()) {
  const people = dir.filter((p) => p.id !== state.userId && !exclude.has(p.id));
  const sel = new Set();
  const q = h('input', { type: 'search', placeholder: 'Rechercher un frère ou une sœur…', 'aria-label': 'Rechercher' });
  const box = h('div', { class: 'checklist' });
  const count = h('span', { class: 'muted small' }, 'Personne de choisi');
  const draw = () => { const n = norm(q.value); box.replaceChildren(...(people.length ? people.filter((p) => !n || norm(fullName(p)).includes(n)).map((p) => h('label', { class: 'check person-check' },
    h('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => { e.target.checked ? sel.add(p.id) : sel.delete(p.id); count.textContent = sel.size ? `${sel.size} choisi${sel.size > 1 ? 's' : ''}` : 'Personne de choisi'; } }), avatar(p, 'xs'), fullName(p))) : [h('p', { class: 'muted small' }, 'Tout le monde fait déjà partie du groupe.')])); };
  q.addEventListener('input', debounce(draw, 120)); draw();
  return { node: h('div', { class: 'stack sm' }, q, box, count), selected: () => [...sel] };
}

async function groupForm(g, ctx) {
  const dir = g ? [] : await api.directory().catch(() => []);
  const name = h('input', { id: 'gf-n', maxlength: 80, value: g?.name || '', placeholder: 'Ex. Prière du matin, Couple en Christ…' });
  const desc = h('textarea', { id: 'gf-d', rows: 2, maxlength: 300, placeholder: 'À quoi sert ce groupe ? (facultatif)' }); desc.value = g?.description || '';
  const picker = g ? null : peoplePicker(dir);
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    if (!name.value.trim()) { err.textContent = 'Donne un nom au groupe.'; return; }
    try {
      if (g) { await api.updateGroup(g.id, name.value, desc.value); close(); toast('Groupe modifié'); ctx.rerender(); }
      else { const id = await api.createGroup(name.value, desc.value, picker.selected()); close(); toast(picker.selected().length ? 'Groupe créé : les invitations sont envoyées 🙏' : 'Groupe créé'); location.hash = `#/groupes/${id}`; }
    } catch (e) { err.textContent = e.message; }
  }) }, icon('check'), g ? 'Enregistrer' : 'Créer le groupe');
  const close = openModal(g ? 'Modifier le groupe' : 'Créer un groupe', h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'gf-n' }, 'Nom du groupe'), name),
    h('div', { class: 'field' }, h('label', { for: 'gf-d' }, 'Description'), desc),
    picker ? h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Inviter des personnes'), picker.node) : null,
    picker ? h('p', { class: 'hint' }, 'Chaque personne reçoit une invitation et choisit de rejoindre ou non.') : null,
    err, h('div', { class: 'row end' }, save)), { wide: true });
}

async function groupChat(ctx, gid) {
  const groups = await api.myGroups();
  const g = groups.find((x) => x.id === gid && x.status === 'joined');
  if (!g) return h('div', { class: 'stack lg' }, empty('Ce groupe n\'existe plus, ou tu n\'en fais pas partie.'), h('a', { class: 'btn', href: '#/groupes' }, icon('back'), 'Mes groupes'));
  const admin = g.role === 'admin';
  const chat = chatPanel({
    kind: 'mgroup', showSender: true, canModerate: admin || state.me.is_super || can('moderation'), canGroupPin: admin || state.me.is_super || can('moderation'), uploadPrefix: () => `mg/${gid}/`,
    load: async () => { const ms = await api.mgroupMessages(gid); await api.signedUrls(ms.map((m) => m.sender && m.sender.photo_path)); return ms; },
    send: (body, att) => api.sendMgroupMessage(gid, body, att), onChanged: () => ctx.refreshCounters && ctx.refreshCounters(),
    emptyText: 'Le groupe est prêt. Écris le premier message, envoie une note vocale, une vidéo ou un fichier !',
  });
  const settings = async () => {
    const [people, dir] = await Promise.all([api.groupMembers(gid), admin ? api.directory().catch(() => []) : []]);
    await api.signedUrls(people.map((p) => p.photo_path));
    const body = h('div', { class: 'stack' });
    const act = async (fn, msg, after) => { try { await fn(); toast(msg); close(); after ? after() : settings(); } catch (e) { toast(e.message, true); } };
    if (g.description) body.append(h('p', { class: 'muted' }, g.description));
    if (admin) {
      const pick = peoplePicker(dir, new Set(people.map((p) => p.id)));
      body.append(h('details', { class: 'card' }, h('summary', { class: 'strong' }, icon('plus'), ' Inviter des personnes'), h('div', { class: 'stack', }, pick.node,
        h('div', { class: 'row end' }, h('button', { class: 'btn primary sm', type: 'button', onclick: () => { if (!pick.selected().length) return; act(() => api.inviteGroup(gid, pick.selected()), 'Invitations envoyées'); } }, icon('send'), 'Inviter')))));
    }
    body.append(h('div', { class: 'stack sm' }, h('strong', null, `Membres (${people.filter((p) => p.status === 'joined').length})`),
      people.map((p) => h('div', { class: 'person' }, avatar(p), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(p)), h('div', { class: 'sub' }, p.status === 'invited' ? 'Invitation envoyée' : p.role === 'admin' ? 'Responsable du groupe' : 'Membre')),
        admin && p.id !== state.userId ? h('div', { class: 'row' },
          p.status === 'joined' ? h('button', { class: 'btn xs ghost', type: 'button', onclick: () => act(() => api.manageGroupMember(gid, p.id, p.role === 'admin' ? 'member' : 'admin'), p.role === 'admin' ? 'N\'est plus responsable' : 'Est maintenant responsable') }, p.role === 'admin' ? 'Retirer responsable' : 'Nommer responsable') : null,
          h('button', { class: 'btn xs ghost danger', type: 'button', onclick: async () => { if (await confirmBox(`Retirer ${fullName(p)} du groupe ?`, 'Retirer')) act(() => api.manageGroupMember(gid, p.id, 'remove'), 'Retiré du groupe'); } }, p.status === 'invited' ? 'Annuler' : 'Retirer')) : null))));
    body.append(h('div', { class: 'row wrap' },
      admin ? h('button', { class: 'btn sm', type: 'button', onclick: () => { close(); groupForm(g, ctx); } }, icon('edit'), 'Renommer') : null,
      h('button', { class: 'btn sm ghost danger', type: 'button', onclick: async () => { if (await confirmBox('Quitter ce groupe ? Tu ne verras plus ses messages.', 'Quitter')) act(() => api.leaveGroup(gid), 'Tu as quitté le groupe', () => { location.hash = '#/groupes'; }); } }, icon('logout'), 'Quitter le groupe'),
      admin ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (await confirmBox('Supprimer définitivement ce groupe et tous ses messages pour tout le monde ?', 'Supprimer')) act(() => api.deleteGroup(gid), 'Groupe supprimé', () => { location.hash = '#/groupes'; }); } }, icon('trash'), 'Supprimer le groupe') : null));
    const close = openModal(g.name, body, { wide: true });
  };
  await chat.reload(true);
  ctx.refreshCounters && ctx.refreshCounters();
  return chatScreen({ back: '#/groupes', lead: groupAvatar(g.name, 'sm'), title: g.name, chat: chat.node,
    sub: `${g.members} membre${g.members > 1 ? 's' : ''} · touche ⚙ pour les voir`,
    actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Paramètres du groupe', title: 'Membres et paramètres', onclick: settings }, icon(admin ? 'gear' : 'users'))] }).node;
}
