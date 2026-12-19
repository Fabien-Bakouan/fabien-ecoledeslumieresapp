// supabase-js 2.45.4 (licence MIT) copié dans le dépôt : un seul fichier, servi par notre site (plus rapide que le CDN).
import './vendor/supabase.js';
const { createClient } = self.supabase;
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const configured = !/VOTRE/.test(SUPABASE_URL) && !/VOTRE/.test(SUPABASE_ANON_KEY);
export const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

export function frError(e) {
  const m = (e && e.message) || String(e || '');
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
  if (/already registered|already been registered/i.test(m)) return 'Un compte existe déjà avec cet e-mail. Connecte-toi plutôt.';
  if (/rate limit|too many/i.test(m)) return 'Trop de tentatives. Réessaie dans quelques minutes.';
  if (/at least \d+ characters/i.test(m)) return 'Le mot de passe est trop court (8 caractères minimum).';
  if (/valid email|invalid email/i.test(m)) return 'Adresse e-mail invalide.';
  if (/Email not confirmed/i.test(m)) return 'Confirme d\'abord ton e-mail (lien reçu par courrier).';
  if (/row-level security|permission denied/i.test(m)) return 'Action non autorisée.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Connexion impossible. Vérifie ton réseau.';
  return m;
}
const ok = (res) => { if (res.error) throw new Error(frError(res.error)); return res.data; };

/* ---- profils ---- */
export const getProfile = async (id) => ok(await sb.from('profiles').select('*').eq('id', id).maybeSingle());
export const updateProfile = async (id, patch) => ok(await sb.from('profiles').update(patch).eq('id', id).select().single());
export const listProfiles = async () => ok(await sb.from('profiles').select('*').order('nom'));
export const directory = async () => ok(await sb.rpc('get_directory')) || [];

/* ---- photos ---- */
const urlCache = new Map();
export async function signedUrls(paths) {
  const todo = [...new Set(paths.filter((p) => p && !urlCache.has(p)))];
  if (todo.length) {
    const { data } = await sb.storage.from('avatars').createSignedUrls(todo, 3600);
    (data || []).forEach((d) => { if (d.signedUrl && d.path) urlCache.set(d.path, d.signedUrl); });
  }
  return paths.map((p) => urlCache.get(p) || null);
}
export async function signedUrl(path) { return path ? (await signedUrls([path]))[0] : null; }
export async function uploadPhoto(userId, blob, oldPath) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const r = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
  if (r.error) throw new Error(frError(r.error));
  await updateProfile(userId, { photo_path: path });
  if (oldPath) { urlCache.delete(oldPath); await sb.storage.from('avatars').remove([oldPath]); }
  return path;
}
export async function removePhoto(userId, oldPath) {
  await updateProfile(userId, { photo_path: null });
  if (oldPath) { urlCache.delete(oldPath); await sb.storage.from('avatars').remove([oldPath]); }
}

/* ---- réglages ---- */
export async function loadSettings() {
  const rows = ok(await sb.from('settings').select('*')) || [];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
export const saveSetting = async (key, value) => ok(await sb.from('settings').upsert({ key, value }));

/* ---- réunions & annonces ---- */
export const listMeetings = async () => ok(await sb.from('meetings').select('*').order('starts_at', { ascending: true })) || [];
export async function saveMeeting(m) {
  return m.id ? ok(await sb.from('meetings').update(m).eq('id', m.id).select().single()) : ok(await sb.from('meetings').insert(m).select().single());
}
export const setMeetingAudience = async (mid, audience, users, groups, notify) => ok(await sb.rpc('set_meeting_audience', { mid, p_audience: audience, p_users: users, p_groups: groups, p_notify: !!notify }));
export const getMeetingAudience = async (mid) => ok(await sb.rpc('get_meeting_audience', { mid }));
export const listAudienceGroups = async () => ok(await sb.rpc('list_audience_groups')) || [];
export const deleteMeeting = async (id) => ok(await sb.from('meetings').delete().eq('id', id));
export const listAnnouncements = async () => ok(await sb.from('announcements').select('*').order('created_at', { ascending: false })) || [];
export async function saveAnnouncement(a) {
  return a.id ? ok(await sb.from('announcements').update(a).eq('id', a.id)) : ok(await sb.from('announcements').insert(a));
}
export const deleteAnnouncement = async (id) => ok(await sb.from('announcements').delete().eq('id', id));

/* ---- prière ---- */
export const listPrayers = async () => ok(await sb.rpc('get_prayer_requests')) || [];
export const addPrayer = async (author_id, content, anonymous) => ok(await sb.from('prayer_requests').insert({ author_id, content, anonymous }));
export const setPrayerStatus = async (rid, s) => ok(await sb.rpc('set_prayer_status', { rid, new_status: s }));
export const deletePrayer = async (id) => ok(await sb.from('prayer_requests').delete().eq('id', id));

/* ---- commissions ---- */
export const listCommissions = async () => ok(await sb.from('commissions').select('*').order('position')) || [];
export const myMemberships = async (uid) => ok(await sb.from('commission_members').select('*').eq('user_id', uid)) || [];
export const requestJoin = async (cid, uid) => ok(await sb.from('commission_members').insert({ commission_id: cid, user_id: uid, status: 'pending' }));
export const leaveCommission = async (cid, uid) => ok(await sb.from('commission_members').delete().eq('commission_id', cid).eq('user_id', uid));
export const commissionMembers = async (cid) => ok(await sb.rpc('get_commission_members', { cid })) || [];
export const adminCommissionRows = async () =>
  ok(await sb.from('commission_members').select('commission_id,user_id,status,created_at,profiles(nom,prenoms)').order('created_at')) || [];
export const setMembership = async (cid, uid, status) =>
  ok(await sb.from('commission_members').update({ status }).eq('commission_id', cid).eq('user_id', uid));

export const setMemberStatus = async (uid, s) => ok(await sb.rpc('set_member_status', { uid, new_status: s }));
export const commissionRequests = async () => ok(await sb.rpc('get_commission_requests')) || [];

/* ---- fichiers ---- */
export async function uploadTo(bucket, path, file) {
  const r = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || 'application/octet-stream', cacheControl: '3600' });
  if (r.error) throw new Error(frError(r.error));
  return path;
}
/* Liens signés valables 1 h, gardés en mémoire 50 min : les vidéos et vocaux ne se rechargent pas à chaque rafraîchissement. */
const fileCache = new Map();
export async function fileUrl(bucket, path, { download } = {}) {
  const key = `${bucket}|${path}|${download || ''}`, hit = fileCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const r = await sb.storage.from(bucket).createSignedUrl(path, 3600, download ? { download: download === true ? '' : download } : undefined);
  if (r.error) throw new Error(frError(r.error));
  fileCache.set(key, { url: r.data.signedUrl, exp: Date.now() + 50 * 60000 });
  return r.data.signedUrl;
}
export const removeFiles = async (bucket, paths) => { if (paths.length) await sb.storage.from(bucket).remove(paths); };

/* ---- À propos, documents, dons ---- */
export const getAbout = async () => ok(await sb.from('site_pages').select('*').eq('key', 'about').maybeSingle());
export const saveAbout = async (body, uid) => ok(await sb.from('site_pages').update({ body, updated_by: uid, updated_at: new Date().toISOString() }).eq('key', 'about'));
export const listLibrary = async () => ok(await sb.from('library_items').select('*').order('created_at', { ascending: false })) || [];
export const addLibraryItem = async (row) => ok(await sb.from('library_items').insert(row));
export const deleteLibraryItem = async (id) => ok(await sb.from('library_items').delete().eq('id', id));
export const getDonation = async () => ok(await sb.from('donation_info').select('*').eq('id', 1).maybeSingle());
export const saveDonation = async (patch) => ok(await sb.from('donation_info').update(patch).eq('id', 1).select().single());
export const donationAudit = async () => ok(await sb.from('donation_audit').select('*').order('changed_at', { ascending: false }).limit(20)) || [];

/* ---- export ---- */
export const membersExport = async () => ok(await sb.rpc('get_members_export')) || [];
export const logExport = async (nb, fields) => ok(await sb.rpc('log_export', { nb, fields }));
export const exportAudit = async () => ok(await sb.from('export_audit').select('*').order('exported_at', { ascending: false }).limit(20)) || [];

/* ---- assistance ---- */
export const openTicket = async (subject, body) => ok(await sb.rpc('open_ticket', { subject, body }));
export const memberReply = async (tid, body, attachments = []) => ok(await sb.rpc('member_reply', { tid, body, attachments }));
export const staffReply = async (tid, body, attachments = []) => ok(await sb.rpc('staff_reply', { tid, body, attachments }));
export const myTickets = async () => ok(await sb.rpc('get_my_tickets')) || [];
export const ticketMessages = async (tid) => ok(await sb.rpc('get_ticket_messages', { tid })) || [];
export const markTicketRead = async (tid) => ok(await sb.rpc('mark_ticket_read', { tid }));
export const staffTickets = async () => ok(await sb.rpc('get_staff_tickets')) || [];
export const staffMessages = async (tid) => ok(await sb.rpc('get_staff_messages', { tid })) || [];
export const takeTicket = async (tid) => ok(await sb.rpc('take_ticket', { tid }));
export const releaseTicket = async (tid) => ok(await sb.rpc('release_ticket', { tid }));
export const setTicketStatus = async (tid, st) => ok(await sb.rpc('set_ticket_status', { tid, st }));
export const adminStartThread = async (recipients, subject, body) => ok(await sb.rpc('admin_start_thread', { recipients, subject, body }));
export const setAssistanceAccess = async (uid, allow) => ok(await sb.rpc('set_assistance_access', { uid, allow }));

/* ---- réseau et messages privés ---- */
export const getNetwork = async () => ok(await sb.rpc('get_network')) || [];
export const dmMeta = async (other) => ok(await sb.rpc('get_dm_meta', { other }));
export const conversation = async (other) => ok(await sb.rpc('get_conversation', { other })) || [];
export const sendDm = async (recipient, body, attachments = []) => ok(await sb.rpc('send_dm', { recipient, body, attachments }));
export const markDmRead = async (other) => ok(await sb.rpc('mark_dm_read', { other }));
export const setMessageReply = async (kind, mid, rkind, rid) => ok(await sb.rpc('set_message_reply', { p_kind: kind, p_mid: mid, p_reply_kind: rkind, p_reply_id: rid }));
export const reactMessage = async (kind, mid, emoji) => ok(await sb.rpc('react_message', { p_kind: kind, p_mid: mid, p_emoji: emoji || null }));
export const messageReactions = async (kind, ids) => (ids.length ? ok(await sb.rpc('get_message_reactions', { p_kind: kind, p_ids: ids })) : {}) || {};
export const markDmReceived = async () => ok(await sb.rpc('mark_dm_received'));
export const markDmPlayed = async (mid) => ok(await sb.rpc('mark_dm_played', { mid }));
export const setReadReceipts = async (on) => ok(await sb.rpc('set_read_receipts', { p_on: !!on }));
export const netInvite = async (target) => ok(await sb.rpc('net_invite', { target }));
export const netRespond = async (from_user, accept) => ok(await sb.rpc('net_respond', { from_user, accept }));
export const netRemove = async (other) => ok(await sb.rpc('net_remove', { other }));
export const netState = async (other) => ok(await sb.rpc('net_state', { other }));
export const counters = async () => (ok(await sb.rpc('get_counters')) || {});
export const myNotifications = async () => ok(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)) || [];
export const markNotificationsRead = async () => ok(await sb.rpc('mark_notifications_read'));
/* Fil des nouveautés (posts, annonces, réunions…) */
export const listActivity = async () => ok(await sb.from('activity').select('id,kind,title,body,url,actor,created_at').order('created_at', { ascending: false }).limit(40)) || [];
export const activitySeenAt = async () => ok(await sb.rpc('activity_seen_at'));
export const markActivitySeen = async () => ok(await sb.rpc('mark_activity_seen'));
/* Notifications sur le téléphone */
export const savePushSub = async (s) => ok(await sb.rpc('save_push_subscription', { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_ua: s.ua || null }));
export const deletePushSub = async (endpoint) => ok(await sb.rpc('delete_push_subscription', { p_endpoint: endpoint }));
export const getPushPrefs = async () => ok(await sb.rpc('get_push_prefs')) || {};
export const setPushPrefs = async (p) => ok(await sb.rpc('set_push_prefs', { p }));
export const sendTestPush = async () => ok(await sb.rpc('send_test_push'));
export const assistanceAdmins = async () => ok(await sb.rpc('get_assistance_admins')) || [];

/* ---- modifier, supprimer, épingler ---- */
export const editMessage = async (kind, mid, new_body) => ok(await sb.rpc('edit_message', { kind, mid, new_body }));
export const deleteMessage = async (kind, mid, for_all) => ok(await sb.rpc('delete_message', { kind, mid, for_all }));
export const setMark = async (kind, ref, pin = null, star = null) => ok(await sb.rpc('set_mark', { kind, ref, pin, star }));
export const myMarks = async () => ok(await sb.from('user_marks').select('*')) || [];
export const markedMessages = async () => ok(await sb.rpc('get_marked_messages')) || [];
export const acceptPrivacy = async () => ok(await sb.rpc('accept_privacy'));
export const updateLibraryItem = async (id, patch) => ok(await sb.from('library_items').update(patch).eq('id', id));
/* ---- commissions : groupes ---- */
export const commissionMeta = async () => ok(await sb.rpc('get_commission_meta')) || [];
export const groupMessages = async (cid) => ok(await sb.rpc('get_group_messages', { cid })) || [];
export const sendGroupMessage = async (cid, body, attachments = []) => ok(await sb.rpc('send_group_message', { cid, body, attachments }));
export const pinGroupMessage = async (mid, pin) => ok(await sb.rpc('pin_group_message', { mid, pin }));
export const decideRequest = async (cid, uid, approve) => ok(await sb.rpc('decide_commission_request', { cid, uid, approve }));
export const removeCommissionMember = async (cid, uid) => ok(await sb.rpc('remove_commission_member', { cid, uid }));
export const setCommissionSub = async (cid, uid, on) => ok(await sb.rpc('set_commission_sub', { cid, uid, p_on: on }));
export const setCommissionLeader = async (cid, uid) => ok(await sb.rpc('set_commission_leader', { cid, uid }));
export const setAnnounceOnly = async (cid, v) => ok(await sb.rpc('set_commission_announce_only', { cid, v }));

/* ---- verset de la semaine, méditation du jour ---- */
export const listDaily = async () => ok(await sb.from('daily_items').select('*')) || [];
export const saveDaily = async (row) => ok(await sb.from('daily_items').upsert(row));
/* ---- notifications de l'administration ---- */
export const listBroadcasts = async () => ok(await sb.from('broadcasts').select('*').order('created_at', { ascending: false }).limit(60)) || [];
export const myBroadcastReads = async () => ok(await sb.from('broadcast_reads').select('broadcast_id')) || [];
export const markBroadcastsRead = async (ids, uid) => { if (ids.length) ok(await sb.from('broadcast_reads').upsert(ids.map((id) => ({ broadcast_id: id, user_id: uid })), { ignoreDuplicates: true })); };
export const sendBroadcast = async (row) => ok(await sb.from('broadcasts').insert(row));
export const deleteBroadcast = async (id) => ok(await sb.from('broadcasts').delete().eq('id', id));
/* ---- signalements ---- */
export const reportContent = async (kind, ref, reason) => ok(await sb.rpc('report_content', { kind, ref, reason }));
export const listReports = async () => ok(await sb.from('reports').select('*').order('created_at', { ascending: false }).limit(100)) || [];
export const setReportStatus = async (id, status) => ok(await sb.from('reports').update({ status }).eq('id', id));

/* ---- étape 2 : méditations personnelles, partage, surlignages ---- */
export const listMeditations = async () => ok(await sb.from('meditations').select('id, owner_id, title, body, created_at, updated_at').order('updated_at', { ascending: false })) || [];
export const getMeditation = async (id) => ok(await sb.from('meditations').select('*').eq('id', id).maybeSingle());
export const saveMeditation = async (m) => (m.id
  ? ok(await sb.from('meditations').update({ title: m.title, body: m.body, updated_at: new Date().toISOString() }).eq('id', m.id).select('id').single())
  : ok(await sb.from('meditations').insert({ title: m.title, body: m.body, owner_id: m.owner_id }).select('id').single()));
export const deleteMeditation = async (id) => ok(await sb.from('meditations').delete().eq('id', id));
export const meditationShares = async (id) => ok(await sb.from('meditation_shares').select('user_id, created_at').eq('meditation_id', id)) || [];
export const shareMeditation = async (id, users) => ok(await sb.rpc('share_meditation', { mid: id, users }));
export const unshareMeditation = async (id, user) => ok(await sb.from('meditation_shares').delete().eq('meditation_id', id).eq('user_id', user));
export const chapterHighlights = async (version, book, chapter) => ok(await sb.from('bible_highlights').select('verse, color').eq('version', version).eq('book', book).eq('chapter', chapter)) || [];
export const setHighlights = async (version, book, chapter, verses, color) => {
  if (!color) return ok(await sb.from('bible_highlights').delete().eq('version', version).eq('book', book).eq('chapter', chapter).in('verse', verses));
  return ok(await sb.from('bible_highlights').upsert(verses.map((verse) => ({ version, book, chapter, verse, color }))));
};
export const myHighlights = async () => ok(await sb.from('bible_highlights').select('version, book, chapter, verse, color, created_at').order('created_at', { ascending: false }).limit(300)) || [];

/* ---- étape 3 : enseignements, louange ---- */
export const listTeachings = async () => ok(await sb.from('teachings').select('*').order('published_at', { ascending: false })) || [];
export const saveTeaching = async (t) => (t.id ? ok(await sb.from('teachings').update(t).eq('id', t.id)) : ok(await sb.from('teachings').insert(t)));
export const listPodcasts = async () => ok(await sb.from('podcasts').select('*').order('published_at', { ascending: false })) || [];
export const savePodcast = async (p) => (p.id ? ok(await sb.from('podcasts').update(p).eq('id', p.id)) : ok(await sb.from('podcasts').insert(p)));
export const deletePodcast = async (id) => ok(await sb.from('podcasts').delete().eq('id', id));
export const markAllNoticesSeen = async () => ok(await sb.rpc('mark_all_notices_seen'));
export const deleteTeaching = async (id) => ok(await sb.from('teachings').delete().eq('id', id));
export const listSongs = async () => ok(await sb.from('songs').select('*').order('title')) || [];
export const saveSong = async (s) => (s.id ? ok(await sb.from('songs').update(s).eq('id', s.id)) : ok(await sb.from('songs').insert(s)));
export const deleteSong = async (id) => ok(await sb.from('songs').delete().eq('id', id));

/* ---- étape 4 : mini-groupes de membres ---- */
export const myGroups = async () => ok(await sb.rpc('get_my_mgroups')) || [];
export const createGroup = async (name, desc, invitees) => ok(await sb.rpc('create_mgroup', { gname: name, gdesc: desc, invitees }));
export const inviteGroup = async (gid, users) => ok(await sb.rpc('invite_mgroup', { gid, users }));
export const respondGroup = async (gid, accept) => ok(await sb.rpc('respond_mgroup', { gid, accept }));
export const leaveGroup = async (gid) => ok(await sb.rpc('leave_mgroup', { gid }));
export const manageGroupMember = async (gid, uid, action) => ok(await sb.rpc('manage_mgroup_member', { gid, uid, action }));
export const requestGroup = async (f) => ok(await sb.rpc('request_mgroup', { p_nom: f.nom, p_prenoms: f.prenoms, p_ministere: f.ministere, p_name: f.name, p_desc: f.desc, p_motivation: f.motivation, p_invitees: f.invitees }));
export const groupRequests = async () => ok(await sb.rpc('get_mgroup_requests')) || [];
export const decideGroupRequest = async (id, okay, reply) => ok(await sb.rpc('decide_mgroup_request', { p_id: id, p_ok: okay, p_reply: reply || null }));
export const updateGroup = async (gid, name, desc) => ok(await sb.rpc('update_mgroup', { gid, gname: name, gdesc: desc }));
export const deleteGroup = async (gid) => ok(await sb.rpc('delete_mgroup', { gid }));
export const groupMembers = async (gid) => ok(await sb.rpc('get_mgroup_members', { gid })) || [];
export const mgroupMessages = async (gid) => ok(await sb.rpc('get_mgroup_messages', { gid })) || [];
export const sendMgroupMessage = async (gid, body, attachments = []) => ok(await sb.rpc('send_mgroup_message', { gid, body, attachments }));
export const pinMgroupMessage = async (mid, pin) => ok(await sb.rpc('pin_mgroup_message', { mid, pin }));
export const pinDmMessage = async (mid, pin) => ok(await sb.rpc('pin_dm_message', { mid, pin }));

/* Dons signalés par les membres */
export const reportGift = async (g) => ok(await sb.rpc('report_gift', { p_kind: g.kind, p_amount: g.amount, p_method: g.method, p_note: g.note, p_attachments: g.attachments }));
export const getGiftReports = async () => ok(await sb.rpc('get_gift_reports')) || [];
export const confirmGift = async (id, reply) => ok(await sb.rpc('confirm_gift', { p_id: id, p_reply: reply }));
export const deleteGiftReport = async (id) => ok(await sb.rpc('delete_gift_report', { p_id: id }));
export const storageUsage = async () => ok(await sb.rpc('get_storage_usage')) || {};
export const storageHistory = async (days = 90) => ok(await sb.rpc('get_storage_history', { p_days: days })) || [];
export const storageAlert = async () => ok(await sb.rpc('get_storage_alert')) || { enabled: true, threshold: 80 };
export const setStorageAlert = async (enabled, threshold) => ok(await sb.rpc('set_storage_alert', { p_enabled: enabled, p_threshold: threshold }));

/* Réactions et commentaires sous les posts */
export const postSocial = async (ids) => (ids.length ? ok(await sb.rpc('get_post_social', { item_ids: ids })) : {}) || {};
export const reactPost = async (item, emoji) => ok(await sb.rpc('react_post', { p_item: item, p_emoji: emoji || null }));
export const postComments = async (item) => ok(await sb.rpc('get_post_comments', { p_item: item })) || [];
export const addPostComment = async (item, body, parent) => ok(await sb.rpc('add_post_comment', { p_item: item, p_body: body, p_parent: parent || null }));
export const editPostComment = async (id, body) => ok(await sb.rpc('edit_post_comment', { p_id: id, p_body: body }));
export const deletePostComment = async (id) => ok(await sb.rpc('delete_post_comment', { p_id: id }));
export const likeComment = async (id, on) => ok(await sb.rpc('like_comment', { p_id: id, p_on: on }));

/* ---- discussions épinglées (chacun pour soi) ---- */
export const chatPins = async () => ok(await sb.from('chat_pins').select('other_id, pinned_at')) || [];
export async function setChatPin(otherId, on) {
  if (on) ok(await sb.from('chat_pins').insert({ other_id: otherId }));
  else ok(await sb.from('chat_pins').delete().eq('other_id', otherId));
}

/* ---- photos de fond des discussions ----
   « mine » = photo personnelle (vue par soi seul) ; « shared » = photo du groupe posée par un responsable. */
export const chatBackground = async (kind, target) => ok(await sb.rpc('get_chat_background', { p_kind: kind, p_target: String(target) })) || {};
export async function uploadBackground(userId, blob) {
  const path = `${userId}/bg-${crypto.randomUUID()}.jpg`;
  const r = await sb.storage.from('avatars').upload(path, blob, { contentType: blob.type || 'image/jpeg', cacheControl: '3600' });
  if (r.error) throw new Error(frError(r.error));
  return path;
}
export const removeOwnFile = async (path) => { if (path) await sb.storage.from('avatars').remove([path]).catch(() => {}); };
export async function setMyBackground(kind, target, path) {
  if (path) ok(await sb.from('chat_backgrounds').upsert({ kind, target: String(target), path, updated_at: new Date().toISOString() }));
  else ok(await sb.from('chat_backgrounds').delete().eq('kind', kind).eq('target', String(target)));
}
export const setSharedBackground = async (kind, target, path) => ok(await sb.rpc('set_shared_background', { p_kind: kind, p_target: String(target), p_path: path }));

/* ---- libérer de l'espace (Fondateur) ---- */
export const bigFiles = async (olderDays = 0, kind = null, limit = 60) => ok(await sb.rpc('get_big_files', { p_limit: limit, p_older_days: olderDays, p_kind: kind })) || [];
export const deleteFiles = async (ids) => ok(await sb.rpc('delete_files', { p_ids: ids }));
export const cleanOldFiles = async (days, kinds, dry) => ok(await sb.rpc('clean_old_files', { p_days: days, p_kinds: kinds, p_dry: dry }));

/* ---- groupes et commissions épinglés ---- */
export const listPins = async (kind) => ok(await sb.from('list_pins').select('target, pinned_at').eq('kind', kind)) || [];
export async function setListPin(kind, target, on) {
  if (on) ok(await sb.from('list_pins').insert({ kind, target: String(target) }));
  else ok(await sb.from('list_pins').delete().eq('kind', kind).eq('target', String(target)));
}
/* ---- supervision des groupes (Fondateur, admins « groups ») ---- */
export const adminGroups = async () => ok(await sb.rpc('admin_list_mgroups')) || [];
export const adminDeleteGroup = async (gid, reason) => ok(await sb.rpc('admin_delete_mgroup', { gid, p_reason: reason }));
export const adminWarnGroup = async (gid, reason) => ok(await sb.rpc('admin_warn_mgroup', { gid, p_reason: reason }));
export const adminCancelWarnGroup = async (gid) => ok(await sb.rpc('admin_cancel_warn_mgroup', { gid }));

/* ---- transférer un fichier de discussion vers une autre discussion (copie dans le dossier cible) ---- */
export async function copyChatFile(fromPath, prefix) {
  const base = String(fromPath).split('/').pop().replace(/^[0-9a-f-]{36}-?/, '') || 'fichier';
  const to = `${prefix}${crypto.randomUUID()}-${base}`;
  const r = await sb.storage.from('chat').copy(fromPath, to);
  if (r.error) throw new Error(frError(r.error));
  return to;
}
export const setSelfCommissionMember = async (cid, on) => ok(await sb.rpc('set_self_commission_member', { cid, p_on: on }));
