-- Mise à jour v6 (étape 4) : mini-groupes créés par les membres. N'efface rien.
-- Tout passe par des fonctions sécurisées : les tables n'ont aucune règle d'accès direct.

create table if not exists public.mgroups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  owner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create table if not exists public.mgroup_members (
  group_id uuid not null references public.mgroups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'invited' check (status in ('invited', 'joined')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists mgroup_members_user on public.mgroup_members (user_id);
create table if not exists public.mgroup_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.mgroups(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null default '' check (char_length(body) <= 5000),
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_all boolean not null default false,
  hidden_for uuid[] not null default '{}',
  pinned boolean not null default false
);
create index if not exists mgroup_messages_group on public.mgroup_messages (group_id, created_at desc);
alter table public.mgroups enable row level security;
alter table public.mgroup_members enable row level security;
alter table public.mgroup_messages enable row level security;

create or replace function public.is_mgroup_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_approved() and exists (select 1 from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'joined')
$$;
create or replace function public.is_mgroup_admin(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_approved() and exists (select 1 from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'joined' and role = 'admin')
$$;
create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select trim(prenoms || ' ' || nom) from public.profiles where id = auth.uid()
$$;

create or replace function public.mgroup_invite_internal(gid uuid, users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int; gname text;
begin
  select name into gname from public.mgroups where id = gid;
  with ins as (
    insert into public.mgroup_members (group_id, user_id, invited_by)
    select gid, u, auth.uid() from unnest(users) u
     where u <> auth.uid() and exists (select 1 from public.profiles p where p.id = u and p.status = 'approved')
    on conflict do nothing returning user_id)
  insert into public.notifications (user_id, kind, body, other_id)
    select user_id, 'mgroup', public.my_name() || ' t''invite dans le groupe « ' || gname || ' ». Ouvre « Mes groupes » pour répondre.', auth.uid() from ins;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.mgroup_invite_internal(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.create_mgroup(gname text, gdesc text, invitees uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if (select count(*) from public.mgroups where owner_id = auth.uid()) >= 20 then raise exception 'Tu as déjà créé 20 groupes.'; end if;
  insert into public.mgroups (name, description, owner_id) values (left(trim(gname), 80), left(coalesce(trim(gdesc), ''), 300), auth.uid()) returning id into gid;
  insert into public.mgroup_members (group_id, user_id, role, status, invited_by) values (gid, auth.uid(), 'admin', 'joined', auth.uid());
  perform public.mgroup_invite_internal(gid, coalesce(invitees, '{}'));
  return gid;
end $$;

create or replace function public.invite_mgroup(gid uuid, users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'Seuls les responsables du groupe peuvent inviter.'; end if;
  return public.mgroup_invite_internal(gid, users);
end $$;

create or replace function public.respond_mgroup(gid uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if accept then update public.mgroup_members set status = 'joined', last_read_at = now() where group_id = gid and user_id = auth.uid() and status = 'invited';
  else delete from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'invited'; end if;
end $$;

create or replace function public.leave_mgroup(gid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.mgroup_members where group_id = gid and user_id = auth.uid();
  -- s'il ne reste aucun responsable, le plus ancien membre le devient
  if not exists (select 1 from public.mgroup_members where group_id = gid and role = 'admin' and status = 'joined') then
    update public.mgroup_members set role = 'admin' where (group_id, user_id) = (select group_id, user_id from public.mgroup_members where group_id = gid and status = 'joined' order by created_at limit 1);
  end if;
  if not exists (select 1 from public.mgroup_members where group_id = gid and status = 'joined') then delete from public.mgroups where id = gid; end if;
end $$;

create or replace function public.manage_mgroup_member(gid uuid, uid uuid, action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  if uid = auth.uid() then raise exception 'Utilise « Quitter le groupe ».'; end if;
  if action = 'remove' then delete from public.mgroup_members where group_id = gid and user_id = uid;
  elsif action = 'admin' then update public.mgroup_members set role = 'admin' where group_id = gid and user_id = uid and status = 'joined';
  elsif action = 'member' then update public.mgroup_members set role = 'member' where group_id = gid and user_id = uid;
  else raise exception 'Action inconnue.'; end if;
end $$;

create or replace function public.update_mgroup(gid uuid, gname text, gdesc text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  update public.mgroups set name = left(trim(gname), 80), description = left(coalesce(trim(gdesc), ''), 300) where id = gid;
end $$;

create or replace function public.delete_mgroup(gid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.mgroups where id = gid and owner_id = auth.uid()) and not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  delete from public.mgroups where id = gid;
end $$;

create or replace function public.my_name_of(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(prenoms || ' ' || nom) from public.profiles where id = uid
$$;

create or replace function public.get_my_mgroups() returns setof jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'owner_id', g.owner_id, 'created_at', g.created_at, 'last_at', g.last_at,
      'status', mm.status, 'role', mm.role, 'invited_by', (select public.my_name_of(mm.invited_by)),
      'members', (select count(*) from public.mgroup_members x where x.group_id = g.id and x.status = 'joined'),
      'unread', case when mm.status = 'joined' then (select count(*) from public.mgroup_messages m where m.group_id = g.id and m.created_at > mm.last_read_at and m.sender_id is distinct from auth.uid() and not m.deleted_all) else 0 end,
      'last', (select jsonb_build_object('body', case when m.deleted_all then '' else m.body end, 'att', m.attachments->0, 'mine', m.sender_id = auth.uid(),
                 'who', (select p.prenoms from public.profiles p where p.id = m.sender_id), 'at', m.created_at)
                 from public.mgroup_messages m where m.group_id = g.id and mm.status = 'joined' and not (auth.uid() = any (m.hidden_for)) order by m.created_at desc limit 1))
  from public.mgroup_members mm join public.mgroups g on g.id = mm.group_id
  where mm.user_id = auth.uid() and public.is_approved()
  order by mm.status = 'invited' desc, g.last_at desc
$$;

create or replace function public.get_mgroup_members(gid uuid) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'role', mm.role, 'status', mm.status,
      'photo_path', case when public.can_see(p.visibility, 'photo', p.id) then p.photo_path end)
  from public.mgroup_members mm join public.profiles p on p.id = mm.user_id
  where mm.group_id = gid and public.is_mgroup_member(gid)
  order by mm.status = 'joined' desc, mm.role = 'admin' desc, p.nom
$$;

create or replace function public.get_mgroup_messages(gid uuid) returns setof jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_mgroup_member(gid) then return; end if;
  update public.mgroup_members set last_read_at = now() where group_id = gid and user_id = auth.uid();
  return query
  select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', case when m.deleted_all then '' else m.body end,
      'attachments', case when m.deleted_all then '[]'::jsonb else m.attachments end, 'created_at', m.created_at, 'edited_at', m.edited_at,
      'deleted', m.deleted_all, 'group_pinned', m.pinned,
      'sender', jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'role', p.role, 'is_super', p.is_super,
                 'photo_path', case when public.can_see(p.visibility, 'photo', p.id) then p.photo_path end),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'mgroup' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'mgroup' and um.ref_id = m.id), false))
  from (select * from public.mgroup_messages where group_id = gid and not (auth.uid() = any (hidden_for)) order by created_at desc limit 300) m
  left join public.profiles p on p.id = m.sender_id order by m.created_at;
end $$;

create or replace function public.send_mgroup_message(gid uuid, body text, attachments jsonb default '[]') returns uuid
language plpgsql security definer set search_path = public as $$
declare mid uuid; b text := left(coalesce(trim(body), ''), 5000); gname text;
begin
  if not public.is_mgroup_member(gid) then raise exception 'Tu ne fais pas partie de ce groupe.'; end if;
  if b = '' and jsonb_array_length(coalesce(attachments, '[]')) = 0 then raise exception 'Message vide.'; end if;
  if jsonb_array_length(coalesce(attachments, '[]')) > 3 then raise exception '3 fichiers au maximum.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(attachments, '[]')) a where a->>'path' not like 'mg/' || gid::text || '/%') then raise exception 'Fichier non autorisé.'; end if;
  insert into public.mgroup_messages (group_id, sender_id, body, attachments) values (gid, auth.uid(), b, coalesce(attachments, '[]')) returning id into mid;
  update public.mgroups set last_at = now() where id = gid returning name into gname;
  update public.mgroup_members set last_read_at = now() where group_id = gid and user_id = auth.uid();
  if b ~* '\m(pute|putain|salope|connard|connasse|encul[ée]|niquer?|nique ta|ntm|fdp|porno\w*|bite|chatte|b[aâ]tard|p[ée]d[ée]|baise[rz]?|branle\w*|sexe)\M' then
    insert into public.reports (reporter_id, kind, ref_id, author_id, place, excerpt, attachments, reason)
      values (null, 'mgroup', mid, auth.uid(), 'Groupe de membres : ' || gname, left(b, 2000), coalesce(attachments, '[]'), 'Repéré automatiquement (mot inapproprié)');
    perform public.notify_moderators('Un message avec des mots inappropriés a été repéré dans un groupe de membres. Ouvre Administration › Signalements.');
  end if;
  return mid;
end $$;

create or replace function public.pin_mgroup_message(mid uuid, pin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select group_id into gid from public.mgroup_messages where id = mid;
  if gid is null or not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  update public.mgroup_messages set pinned = pin where id = mid;
end $$;

-- Types de messages : on ajoute « mgroup » aux favoris et aux signalements
alter table public.user_marks drop constraint if exists user_marks_kind_check;
alter table public.user_marks add constraint user_marks_kind_check check (kind = any (array['dm', 'support', 'group', 'mgroup', 'announcement', 'library', 'meeting', 'prayer']));
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('dm', 'group', 'mgroup', 'support', 'other'));

-- Modifier, supprimer, signaler : prise en charge des groupes de membres
create or replace function public.edit_message(kind text, mid uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer := 0; b text := left(coalesce(trim(new_body),''),5000);
begin
  if b = '' then raise exception 'Le message ne peut pas être vide.'; end if;
  if kind = 'dm' then update public.dm_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all;
  elsif kind = 'support' then update public.support_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all and public.can_access_ticket(ticket_id);
  elsif kind = 'group' then update public.commission_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all and public.can_read_commission(commission_id);
  elsif kind = 'mgroup' then update public.mgroup_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all and public.is_mgroup_member(group_id);
  else raise exception 'Type inconnu.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Tu ne peux pas modifier ce message.'; end if;
end $$;

create or replace function public.delete_message(kind text, mid uuid, for_all boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n integer := 0;
begin
  if kind = 'dm' then
    if for_all then update public.dm_messages set deleted_all = true, body = '', attachments = '[]' where id = mid and sender_id = auth.uid();
    else update public.dm_messages set hidden_for = array_append(hidden_for, auth.uid()) where id = mid and not (auth.uid() = any (hidden_for)) and (sender_id = auth.uid() or (recipient_id = auth.uid() and delivered)); end if;
  elsif kind = 'support' then
    if for_all then update public.support_messages set deleted_all = true, body = '', attachments = '[]' where id = mid and sender_id = auth.uid() and public.can_access_ticket(ticket_id);
    else update public.support_messages set hidden_for = array_append(hidden_for, auth.uid()) where id = mid and not (auth.uid() = any (hidden_for)) and public.can_access_ticket(ticket_id); end if;
  elsif kind = 'group' then
    if for_all then update public.commission_messages set deleted_all = true, body = '', attachments = '[]', pinned = false
        where id = mid and public.can_read_commission(commission_id) and (sender_id = auth.uid() or public.can_manage_commission(commission_id));
    else update public.commission_messages set hidden_for = array_append(hidden_for, auth.uid()) where id = mid and not (auth.uid() = any (hidden_for)) and public.can_read_commission(commission_id); end if;
  elsif kind = 'mgroup' then
    if for_all then update public.mgroup_messages set deleted_all = true, body = '', attachments = '[]', pinned = false
        where id = mid and public.is_mgroup_member(group_id) and (sender_id = auth.uid() or public.is_mgroup_admin(group_id));
    else update public.mgroup_messages set hidden_for = array_append(hidden_for, auth.uid()) where id = mid and not (auth.uid() = any (hidden_for)) and public.is_mgroup_member(group_id); end if;
  else raise exception 'Type inconnu.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Tu ne peux pas supprimer ce message.'; end if;
end $$;

create or replace function public.report_content(kind text, ref uuid, reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare b text; a jsonb; au uuid; pl text;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if kind = 'dm' then
    select m.body, m.attachments, m.sender_id, 'Discussion privée' into b, a, au, pl from public.dm_messages m
     where m.id = ref and m.recipient_id = auth.uid() and m.delivered;
  elsif kind = 'group' then
    select m.body, m.attachments, m.sender_id, 'Commission : ' || c.name into b, a, au, pl from public.commission_messages m join public.commissions c on c.id = m.commission_id
     where m.id = ref and public.can_read_commission(m.commission_id);
  elsif kind = 'mgroup' then
    select m.body, m.attachments, m.sender_id, 'Groupe de membres : ' || g.name into b, a, au, pl from public.mgroup_messages m join public.mgroups g on g.id = m.group_id
     where m.id = ref and public.is_mgroup_member(m.group_id);
  elsif kind = 'support' then
    select m.body, m.attachments, m.sender_id, 'Assistance' into b, a, au, pl from public.support_messages m where m.id = ref and public.can_access_ticket(m.ticket_id);
  end if;
  if au is null then raise exception 'Message introuvable.'; end if;
  insert into public.reports (reporter_id, kind, ref_id, author_id, place, excerpt, attachments, reason)
    values (auth.uid(), kind, ref, au, pl, left(coalesce(b, ''), 2000), coalesce(a, '[]'), left(coalesce(reason, ''), 500));
  perform public.notify_moderators('Un contenu a été signalé (' || pl || '). Ouvre Administration › Signalements.');
end $$;

create or replace function public.can_use_chat_path(path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if public.has_perm('moderation') and exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = path) then return true; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'group' and parts[2] ~ '^[a-z0-9_-]{1,40}$' then return public.can_read_commission(parts[2]); end if;
  if parts[1] = 'mg' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.is_mgroup_member(parts[2]::uuid); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2);
  end if;
  return false;
end $$;

create or replace function public.get_marked_messages() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  select jsonb_build_object('kind','dm','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'other_id', case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end,
      'label', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end))
    from public.user_marks u join public.dm_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'dm' and not m.deleted_all and not (auth.uid() = any (m.hidden_for))
     and (m.sender_id = auth.uid() or (m.recipient_id = auth.uid() and m.delivered))
  union all
  select jsonb_build_object('kind','group','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'cid', m.commission_id, 'label', (select c.name from public.commissions c where c.id = m.commission_id))
    from public.user_marks u join public.commission_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'group' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_read_commission(m.commission_id)
  union all
  select jsonb_build_object('kind','mgroup','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'gid', m.group_id, 'label', (select g.name from public.mgroups g where g.id = m.group_id))
    from public.user_marks u join public.mgroup_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'mgroup' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.is_mgroup_member(m.group_id)
  union all
  select jsonb_build_object('kind','support','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'tid', m.ticket_id, 'label', (select t.subject from public.support_tickets t where t.id = m.ticket_id),
      'member_side', exists (select 1 from public.support_tickets t where t.id = m.ticket_id and t.member_id = auth.uid()))
    from public.user_marks u join public.support_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'support' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_access_ticket(m.ticket_id);
end $$;

create or replace function public.get_counters() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_approved() then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'notifs', (select count(*) from public.notifications where user_id = me and read_at is null and kind <> 'moderation'),
    'dm_unread', (select count(*) from public.dm_messages where recipient_id = me and delivered and read_at is null),
    'invites', (select count(*) from public.network_pairs p where (p.user_a = me or p.user_b = me) and p.status = 'pending' and p.inviter <> me
                 and not case when p.user_a = me then p.a_hidden else p.b_hidden end),
    'support_unread', (select count(*) from public.support_tickets t where t.member_id = me and coalesce(t.last_admin_msg_at > coalesce(t.member_read_at, '-infinity'::timestamptz), false)),
    'staff_waiting', (select count(*) from public.support_tickets t where t.status = 'open' and public.can_staff_ticket(t.id)
                       and (select m.from_member from public.support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1)),
    'broadcasts', (select count(*) from public.broadcasts b where (b.recipients is null or me = any (b.recipients)) and b.sender_id is distinct from me
                    and not exists (select 1 from public.broadcast_reads r where r.broadcast_id = b.id and r.user_id = me)),
    'reports', case when public.has_perm('moderation') then (select count(*) from public.reports where status = 'open') else 0 end,
    'mgroup_invites', (select count(*) from public.mgroup_members where user_id = me and status = 'invited'),
    'mgroup_unread', (select count(*) from public.mgroup_members mm join public.mgroup_messages m on m.group_id = mm.group_id
                       where mm.user_id = me and mm.status = 'joined' and m.created_at > mm.last_read_at and m.sender_id is distinct from me and not m.deleted_all));
end $$;
