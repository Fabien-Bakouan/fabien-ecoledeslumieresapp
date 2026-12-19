/* Transférer un ou plusieurs messages vers d'autres discussions (privées, groupes, commissions).
   Les fichiers sont copiés dans le dossier de la discussion de destination, pour que ses membres puissent les lire. */
import { h, icon, toast, openModal, busy, fullName, norm, debounce } from './util.js';
import { state } from './state.js';
import * as api from './api.js';
import { avatar, groupAvatar } from './ui.js';

const pairKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

async function targets() {
  const [people, groups, coms, meta, mine] = await Promise.all([
    api.getNetwork().catch(() => []), api.myGroups().catch(() => []), api.listCommissions().catch(() => []),
    api.commissionMeta().catch(() => []), api.myMemberships(state.userId).catch(() => [])]);
  await api.signedUrls(people.map((p) => p.photo_path)).catch(() => {});
  const M = Object.fromEntries(meta.map((x) => [x.id, x]));
  const out = [];
  people.filter((p) => p.state === 'network').forEach((p) => out.push({ key: 'dm:' + p.id, label: fullName(p), sub: 'Discussion privée', lead: avatar(p, 'sm'),
    send: (b, a) => api.sendDm(p.id, b, a), prefix: `dm/${pairKey(state.userId, p.id)}/`, last: p.last_at || '' }));
  groups.filter((g) => g.status === 'joined').forEach((g) => out.push({ key: 'mg:' + g.id, label: g.name, sub: 'Groupe', lead: groupAvatar(g.name, 'sm'),
    send: (b, a) => api.sendMgroupMessage(g.id, b, a), prefix: `mg/${g.id}/`, last: g.last_at || '' }));
  coms.forEach((c) => {
    const my = mine.find((m) => m.commission_id === c.id && m.status === 'approved'), mt = M[c.id] || {};
    if (!my && !mt.can_read) return;
    if (mt.announce_only && !mt.can_manage) return;
    out.push({ key: 'c:' + c.id, label: c.name, sub: 'Commission', lead: groupAvatar(c.name, 'sm'), send: (b, a) => api.sendGroupMessage(c.id, b, a), prefix: `group/${c.id}/`, last: '' });
  });
  return out.sort((a, b) => (b.last || '').localeCompare(a.last || ''));
}

/** Ouvre le choix des destinataires puis envoie les messages, dans l'ordre. */
export async function forwardMessages(messages, onDone) {
  const list = messages.filter((m) => !m.deleted && (m.body || (m.attachments || []).some((a) => a.path && !a.expired)))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  if (!list.length) { toast('Rien à transférer.', true); return; }
  let all;
  try { all = await targets(); } catch (e) { toast(e.message, true); return; }
  const chosen = new Set();
  const q = h('input', { type: 'search', placeholder: 'Rechercher une personne ou un groupe…', 'aria-label': 'Rechercher' });
  const box = h('div', { class: 'checklist fw-list' });
  const count = h('span', { class: 'muted small' });
  const sendBtn = h('button', { class: 'btn primary', type: 'button', disabled: true }, icon('send'), 'Transférer');
  const paintCount = () => { count.textContent = chosen.size ? `${chosen.size} destinataire${chosen.size > 1 ? 's' : ''}` : 'Choisis au moins un destinataire'; sendBtn.disabled = !chosen.size; };
  const draw = () => { const n = norm(q.value); box.replaceChildren(...all.filter((t) => !n || norm(t.label).includes(n)).map((t) => h('label', { class: 'check person-check fw-item' },
    h('input', { type: 'checkbox', checked: chosen.has(t.key), onchange: (e) => { e.target.checked ? chosen.add(t.key) : chosen.delete(t.key); paintCount(); } }),
    t.lead, h('span', { class: 'grow' }, h('span', { class: 'block strong' }, t.label), h('span', { class: 'muted small' }, t.sub))))); };
  q.addEventListener('input', debounce(draw, 120)); draw(); paintCount();
  sendBtn.addEventListener('click', () => busy(sendBtn, async () => {
    let ok = 0, fail = 0, lastErr = '';
    for (const t of all.filter((x) => chosen.has(x.key))) {
      for (const m of list) {
        try {
          const atts = [];
          for (const a of (m.attachments || []).filter((x) => x.path && !x.expired)) {
            atts.push({ ...a, path: await api.copyChatFile(a.path, t.prefix) });
          }
          await t.send(m.body || '', atts); ok++;
        } catch (e) { fail++; lastErr = e.message; }
      }
    }
    close();
    if (fail) toast(`${ok} message${ok > 1 ? 's' : ''} transféré${ok > 1 ? 's' : ''}, ${fail} impossible${fail > 1 ? 's' : ''} : ${lastErr}`, true);
    else toast(list.length > 1 ? `${list.length} messages transférés` : 'Message transféré');
    onDone && onDone();
  }));
  const close = openModal(list.length > 1 ? `Transférer ${list.length} messages` : 'Transférer le message', h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Le message est renvoyé en ton nom. Les photos, vidéos, vocaux et documents sont copiés.'),
    q, box, h('div', { class: 'row between' }, count, sendBtn)), { wide: true });
}
