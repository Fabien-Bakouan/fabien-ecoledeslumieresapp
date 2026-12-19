import { h, icon, toast, confirmBox, empty, fullName, openModal, busy, norm, debounce } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { avatar, pageHead, chatScreen, groupAvatar } from '../ui.js';
import { chatPanel, messagePreview } from '../chat.js';
import { shortWhen, holdMenu } from './network.js';
import { backgroundButton } from '../chat-bg.js';

/** Mes groupes : petits groupes créés par les membres (discussion, notes vocales, vidéos, fichiers, méditations). */
export async function groupsView(ctx) {
  if (ctx.param) return groupChat(ctx, ctx.param);
  const [groups, reqs, pinList] = await Promise.all([api.myGroups(), api.groupRequests().catch(() => []), api.listPins('mgroup').catch(() => [])]);
  const pins = new Map(pinList.map((x) => [x.target, x.pinned_at]));
  const mine = reqs.filter((r) => r.user_id === state.userId);
  const run = async (fn, msg) => { try { await fn(); if (msg) toast(msg); ctx.rerender(); ctx.refreshCounters && ctx.refreshCounters(); } catch (e) { toast(e.message, true); } };
  const invites = groups.filter((g) => g.status === 'invited');
  // Épinglés d'abord (le dernier épinglé en haut), puis l'ordre habituel.
  const joined = groups.filter((g) => g.status === 'joined').map((g, i) => [g, i]).sort(([a, i], [b, j]) => pins.has(b.id) - pins.has(a.id) || (pins.get(b.id) || '').localeCompare(pins.get(a.id) || '') || i - j).map(([g]) => g);
  const togglePin = (g) => run(() => api.setListPin('mgroup', g.id, !pins.has(g.id)), pins.has(g.id) ? 'Groupe désépinglé' : 'Groupe épinglé en haut');
  return h('div', { class: 'stack lg' },
    pageHead('Mes groupes', 'Crée un petit groupe avec qui tu veux : pour prier, méditer, partager des vidéos, des notes vocales et des fichiers.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => startGroup(ctx) }, icon('plus'), canCreate() ? 'Créer un groupe' : 'Demander un groupe'),
      h('a', { class: 'btn', href: '#/commissions' }, icon('layers'), 'Commissions de l\'École')),
    canCreate() ? null : h('p', { class: 'notice-info' }, icon('shield'), ' Pour garder le site propre, chaque nouveau groupe est validé par un administrateur.'),
    mine.length ? myRequests(mine) : null,
    invites.length ? h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, `Invitations (${invites.length})`),
      invites.map((g) => h('div', { class: 'invite-card' }, groupAvatar(g.name),
        h('div', { class: 'grow' }, h('strong', null, g.name), h('div', { class: 'muted small' }, [g.invited_by ? `Invité par ${g.invited_by}` : null, `${g.members} membre${g.members > 1 ? 's' : ''}`].filter(Boolean).join(' · ')), g.description ? h('div', { class: 'small' }, g.description) : null),
        h('div', { class: 'row' }, h('button', { class: 'btn sm primary', type: 'button', onclick: () => run(() => api.respondGroup(g.id, true), 'Bienvenue dans le groupe 🙌') }, icon('check'), 'Rejoindre'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => run(() => api.respondGroup(g.id, false), 'Invitation refusée') }, 'Refuser'))))) : null,
    joined.length ? h('div', { class: 'conv-list' }, joined.map((g) => holdMenu(h('a', { class: 'conv group' + (pins.has(g.id) ? ' pinned' : ''), href: `#/groupes/${g.id}` }, groupAvatar(g.name),
      h('div', { class: 'conv-mid' },
        h('div', { class: 'conv-top' }, h('span', { class: 'conv-name ell' }, g.name), pins.has(g.id) ? h('span', { class: 'conv-pin', title: 'Épinglé', 'aria-label': 'Épinglé' }, icon('pin')) : null, h('span', { class: 'conv-time' }, shortWhen(g.last ? g.last.at : g.created_at))),
        h('div', { class: 'conv-desc' }, g.last ? [g.last.mine ? 'Toi : ' : g.last.who ? `${g.last.who} : ` : '', messagePreview({ body: g.last.body, att: g.last.att }, 60)] : `${g.members} membre${g.members > 1 ? 's' : ''} · aucun message`)),
      h('div', { class: 'conv-right' }, g.unread ? h('span', { class: 'unread-badge' }, g.unread) : h('span', { class: 'conv-go' }, icon('chevron')))),
      () => [[pins.has(g.id) ? 'Désépingler' : 'Épingler en haut', 'pin', () => togglePin(g)]])))
      : !invites.length ? h('div', { class: 'empty-state' }, h('span', { class: 'es-ico t-coral' }, icon('users')), h('strong', null, 'Aucun groupe pour l\'instant'),
        h('p', { class: 'muted' }, 'Demande la création d\'un groupe et invite des frères et sœurs. Les discussions restent privées entre les membres du groupe.'),
        h('button', { class: 'btn primary sm', type: 'button', onclick: () => startGroup(ctx) }, icon('plus'), canCreate() ? 'Créer un groupe' : 'Demander un groupe')) : null,
    joined.length ? h('p', { class: 'muted small conv-hint' }, 'Astuce : appuie longuement sur un groupe pour l\'épingler en haut.') : null);
}

const canCreate = () => !!(state.me.is_super || can('groups'));
const startGroup = (ctx) => (canCreate() ? groupForm(null, ctx) : requestForm(ctx));
const REQ_STATUS = { pending: ['En attente de validation', 'warn'], approved: ['Acceptée', 'ok'], rejected: ['Non acceptée', 'bad'] };

function myRequests(list) {
  return h('section', { class: 'stack sm' }, h('div', { class: 'section-label' }, 'Mes demandes de groupe'),
    list.map((r) => h('div', { class: 'card req-card' },
      h('div', { class: 'row between' }, h('strong', null, r.name), h('span', { class: `pill ${REQ_STATUS[r.status][1]}` }, REQ_STATUS[r.status][0])),
      r.reply ? h('p', { class: 'small' }, h('b', null, 'Réponse : '), r.reply) : null,
      r.status === 'approved' && r.group_id ? h('a', { class: 'btn sm primary', href: `#/groupes/${r.group_id}` }, icon('chat'), 'Ouvrir le groupe') : null)));
}

/* Demande de création de groupe : validée par un administrateur (droit « groups »). */
async function requestForm(ctx) {
  const dir = await api.directory().catch(() => []);
  const me = state.me;
  const field = (id, label, el, hint) => h('div', { class: 'field' }, h('label', { for: id }, label), el, hint ? h('span', { class: 'hint' }, hint) : null);
  const nom = h('input', { id: 'rq-nom', maxlength: 80, value: me.nom || '' });
  const pre = h('input', { id: 'rq-pre', maxlength: 120, value: me.prenoms || '' });
  const min = h('input', { id: 'rq-min', maxlength: 120, value: me.ministere || '', placeholder: 'Enfant de Dieu' });
  const name = h('input', { id: 'rq-n', maxlength: 80, placeholder: 'Ex. Prière du matin, Couple en Christ…' });
  const desc = h('textarea', { id: 'rq-d', rows: 3, maxlength: 300, required: true, placeholder: 'Présente le groupe : à quoi servira-t-il ?' });
  const why = h('textarea', { id: 'rq-w', rows: 4, maxlength: 1500, placeholder: 'Pourquoi veux-tu créer ce groupe ? Qui va en faire partie ?' });
  const picker = peoplePicker(dir);
  const err = h('p', { class: 'err', role: 'alert' });
  const send = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(send, async () => {
    err.textContent = '';
    if (!nom.value.trim() || !pre.value.trim()) { err.textContent = 'Indique ton nom et ton prénom.'; return; }
    if (!name.value.trim()) { err.textContent = 'Donne un nom au groupe.'; return; }
    if (desc.value.trim().length < 10) { err.textContent = 'Écris une présentation du groupe (10 caractères minimum).'; return; }
    if (why.value.trim().length < 10) { err.textContent = 'Explique en quelques mots pourquoi tu veux créer ce groupe.'; return; }
    if (!(await confirmBox('Envoyer ta demande de création de groupe aux administrateurs ?', 'Envoyer'))) return;
    try {
      await api.requestGroup({ nom: nom.value, prenoms: pre.value, ministere: min.value.trim() || 'Enfant de Dieu', name: name.value, desc: desc.value, motivation: why.value, invitees: picker.selected() });
      close(); toast('Demande envoyée. Les administrateurs vont l\'examiner 🙏'); ctx.rerender();
    } catch (e) { err.textContent = e.message; }
  }) }, icon('send'), 'Envoyer la demande');
  const close = openModal('Demander la création d\'un groupe', h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Un administrateur examine chaque demande et te répond. Si elle est acceptée, le groupe est créé et les personnes choisies reçoivent l\'invitation.'),
    h('div', { class: 'grid2' }, field('rq-nom', 'Nom', nom), field('rq-pre', 'Prénom(s)', pre)),
    field('rq-min', 'Ministère', min, 'Si tu n\'as pas de ministère, laisse « Enfant de Dieu ».'),
    field('rq-n', 'Nom du groupe', name), field('rq-d', 'Présentation du groupe (obligatoire)', desc, 'Les administrateurs autorisés voient cette présentation.'), field('rq-w', 'Raisons ou motivations', why),
    h('p', { class: 'notice-info small' }, icon('shield'), ' En cas de force majeure, le Fondateur de l\'École ou un administrateur autorisé peut supprimer un groupe, même sans en faire partie. Il voit seulement son nom et sa présentation, jamais vos messages.'),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Personnes à inviter (facultatif)'), picker.node),
    err, h('div', { class: 'row end' }, send)), { wide: true });
}

/* Sélection de membres avec recherche */
export function peoplePicker(dir, exclude = new Set(), preselected = []) {
  const people = dir.filter((p) => p.id !== state.userId && !exclude.has(p.id));
  const sel = new Set(preselected);
  const q = h('input', { type: 'search', placeholder: 'Rechercher un frère ou une sœur…', 'aria-label': 'Rechercher' });
  const box = h('div', { class: 'checklist' });
  const count = h('span', { class: 'muted small' }, 'Personne de choisi');
  const draw = () => { const n = norm(q.value); box.replaceChildren(...(people.length ? people.filter((p) => !n || norm(fullName(p)).includes(n)).map((p) => h('label', { class: 'check person-check' },
    h('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => { e.target.checked ? sel.add(p.id) : sel.delete(p.id); count.textContent = sel.size ? `${sel.size} choisi${sel.size > 1 ? 's' : ''}` : 'Personne de choisi'; } }), avatar(p, 'xs'), fullName(p))) : [h('p', { class: 'muted small' }, 'Tout le monde fait déjà partie du groupe.')])); };
  q.addEventListener('input', debounce(draw, 120)); draw();
  if (sel.size) count.textContent = `${sel.size} choisi${sel.size > 1 ? 's' : ''}`;
  return { node: h('div', { class: 'stack sm' }, q, box, count), selected: () => [...sel] };
}

async function groupForm(g, ctx) {
  const dir = g ? [] : await api.directory().catch(() => []);
  const name = h('input', { id: 'gf-n', maxlength: 80, value: g?.name || '', placeholder: 'Ex. Prière du matin, Couple en Christ…' });
  const desc = h('textarea', { id: 'gf-d', rows: 3, maxlength: 300, required: true, placeholder: 'Présente le groupe : à quoi sert-il ?' }); desc.value = g?.description || '';
  const picker = g ? null : peoplePicker(dir);
  const err = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    err.textContent = '';
    if (!name.value.trim()) { err.textContent = 'Donne un nom au groupe.'; return; }
    if (desc.value.trim().length < 10) { err.textContent = 'Écris une présentation du groupe (10 caractères minimum).'; return; }
    if (!(await confirmBox(g ? 'Enregistrer les modifications du groupe ?' : 'Créer ce groupe ?', g ? 'Enregistrer' : 'Créer'))) return;
    try {
      if (g) { await api.updateGroup(g.id, name.value, desc.value); close(); toast('Groupe modifié'); ctx.rerender(); }
      else { const id = await api.createGroup(name.value, desc.value, picker.selected()); close(); toast(picker.selected().length ? 'Groupe créé : les invitations sont envoyées 🙏' : 'Groupe créé'); location.hash = `#/groupes/${id}`; }
    } catch (e) { err.textContent = e.message; }
  }) }, icon('check'), g ? 'Enregistrer' : 'Créer le groupe');
  const close = openModal(g ? 'Modifier le groupe' : 'Créer un groupe', h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'gf-n' }, 'Nom du groupe'), name),
    h('div', { class: 'field' }, h('label', { for: 'gf-d' }, 'Présentation du groupe (obligatoire)'), desc),
    h('p', { class: 'notice-info small' }, icon('shield'), ' En cas de force majeure, le Fondateur de l\'École ou un administrateur autorisé peut supprimer un groupe, même sans en faire partie. Il voit seulement son nom et sa présentation, jamais vos messages.'),
    picker ? h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Inviter des personnes'), picker.node) : null,
    picker ? h('p', { class: 'hint' }, 'Chaque personne reçoit une invitation et choisit de rejoindre ou non.') : null,
    err, h('div', { class: 'row end' }, save)), { wide: true });
}

async function groupChat(ctx, gid) {
  const groups = await api.myGroups();
  const g = groups.find((x) => x.id === gid && x.status === 'joined');
  if (!g) return h('div', { class: 'stack lg' }, empty('Ce groupe n\'existe plus, ou tu n\'en fais pas partie.'), h('a', { class: 'btn', href: '#/groupes' }, icon('back'), 'Mes groupes'));
  const admin = g.role === 'admin';
  const owner = g.owner_id === state.userId;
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
    body.append(h('p', { class: 'muted small' }, icon('shield'), ' En cas de force majeure, le Fondateur de l\'École ou un administrateur autorisé peut supprimer un groupe, même sans en faire partie. Il voit seulement son nom et sa présentation, jamais vos messages.'));
    if (admin) {
      const pick = peoplePicker(dir, new Set(people.map((p) => p.id)));
      body.append(h('details', { class: 'card' }, h('summary', { class: 'strong' }, icon('plus'), ' Inviter des personnes'), h('div', { class: 'stack', }, pick.node,
        h('div', { class: 'row end' }, h('button', { class: 'btn primary sm', type: 'button', onclick: () => { if (!pick.selected().length) return; act(() => api.inviteGroup(gid, pick.selected()), 'Invitations envoyées'); } }, icon('send'), 'Inviter')))));
    }
    body.append(h('div', { class: 'stack sm' }, h('strong', null, `Membres (${people.filter((p) => p.status === 'joined').length})`),
      people.map((p) => {
        const isOwner = p.id === g.owner_id, isAdm = p.role === 'admin';
        const label = p.status === 'invited' ? 'Invitation envoyée' : isOwner ? 'Créateur du groupe' : isAdm ? 'Administrateur' : 'Membre';
        // Le créateur peut tout décider ; les autres administrateurs ne touchent ni au créateur ni aux administrateurs.
        const canTouch = admin && p.id !== state.userId && !isOwner && (!isAdm || owner);
        return h('div', { class: 'person' }, avatar(p), h('div', { class: 'info grow' }, h('div', { class: 'nm' }, fullName(p)), h('div', { class: 'sub' }, label)),
          canTouch ? h('div', { class: 'row' },
            p.status === 'joined' ? (isAdm
              ? h('button', { class: 'btn xs ghost', type: 'button', onclick: async () => { if (await confirmBox(`Révoquer les droits d'administrateur de ${fullName(p)} ? Il restera membre du groupe.`, 'Révoquer')) act(() => api.manageGroupMember(gid, p.id, 'member'), 'N\'est plus administrateur'); } }, 'Révoquer administrateur')
              : h('button', { class: 'btn xs ghost', type: 'button', onclick: async () => { if (await confirmBox(`Nommer ${fullName(p)} administrateur du groupe ? Il pourra inviter et retirer des membres, mais pas le créateur ni les autres administrateurs.`, 'Nommer')) act(() => api.manageGroupMember(gid, p.id, 'admin'), 'Est maintenant administrateur'); } }, 'Nommer administrateur')) : null,
            h('button', { class: 'btn xs ghost danger', type: 'button', onclick: async () => { if (await confirmBox(`Retirer ${fullName(p)} du groupe ?`, 'Retirer')) act(() => api.manageGroupMember(gid, p.id, 'remove'), 'Retiré du groupe'); } }, p.status === 'invited' ? 'Annuler' : 'Retirer')) : null);
      })));
    if (admin) body.append(h('p', { class: 'muted small' }, owner
      ? 'Tu es le créateur : tu peux nommer d\'autres administrateurs, révoquer leurs droits ou les retirer. Toi seul peux supprimer le groupe.'
      : 'Le créateur du groupe a le dernier mot : seul lui peut révoquer ou retirer un administrateur, et supprimer le groupe.'));
    body.append(h('div', { class: 'row wrap' },
      admin ? h('button', { class: 'btn sm', type: 'button', onclick: () => { close(); groupForm(g, ctx); } }, icon('edit'), 'Renommer') : null,
      h('button', { class: 'btn sm ghost danger', type: 'button', onclick: async () => { if (await confirmBox('Quitter ce groupe ? Tu ne verras plus ses messages.', 'Quitter')) act(() => api.leaveGroup(gid), 'Tu as quitté le groupe', () => { location.hash = '#/groupes'; }); } }, icon('logout'), 'Quitter le groupe'),
      owner ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (await confirmBox('Supprimer définitivement ce groupe et tous ses messages pour tout le monde ?', 'Supprimer')) act(() => api.deleteGroup(gid), 'Groupe supprimé', () => { location.hash = '#/groupes'; }); } }, icon('trash'), 'Supprimer le groupe') : null));
    const close = openModal(g.name, body, { wide: true });
  };
  await chat.reload(true);
  ctx.refreshCounters && ctx.refreshCounters();
  const scr = chatScreen({ back: '#/groupes', lead: groupAvatar(g.name, 'sm'), title: g.name, chat: chat.node,
    notice: g.warn_at ? `⚠️ Attention : l'administration de l'École a prévenu que ce groupe risque d'être supprimé prochainement. Motif : ${g.warn_reason || ''}` : null,
    sub: `${g.members} membre${g.members > 1 ? 's' : ''} · touche ⚙ pour les voir`,
    actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Favoris, médias et liens', title: 'Favoris, médias et liens', onclick: () => chat.openInfo() }, icon('star')), backgroundButton({ kind: 'mgroup', target: gid, apply: chat.setBackground }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Paramètres du groupe', title: 'Membres et paramètres', onclick: settings }, icon(admin ? 'gear' : 'users'))] });
  if (g.warn_at) scr.node.querySelector('.cs-notice').classList.add('danger');
  return scr.node;
}
