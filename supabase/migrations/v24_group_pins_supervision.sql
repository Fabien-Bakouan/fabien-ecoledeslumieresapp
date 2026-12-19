-- v24 : épingler groupes et commissions ; supervision des groupes par le Fondateur et les admins « groups ».
-- 1) list_pins : chaque membre épingle ses groupes ('mgroup') et commissions ('group').
create table if not exists public.list_pins (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('mgroup', 'group')),
  target text not null,
  pinned_at timestamptz not null default now(),
  primary key (user_id, kind, target)
);
alter table public.list_pins enable row level security;
drop policy if exists list_pins_own on public.list_pins;
create policy list_pins_own on public.list_pins for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_approved());
revoke all on public.list_pins from anon;
grant select, insert, delete on public.list_pins to authenticated;

-- 2) Description obligatoire (10 caractères minimum) à la création et à la modification d'un groupe.
create or replace function public.request_mgroup(p_nom text, p_prenoms text, p_ministere text, p_name text, p_desc text, p_motivation text, p_invitees uuid[])
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare rid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if (select count(*) from public.mgroup_requests where user_id = auth.uid() and status = 'pending') >= 3 then
    raise exception 'Tu as déjà 3 demandes en attente. Attends la réponse des administrateurs.';
  end if;
  if char_length(trim(coalesce(p_desc, ''))) < 10 then raise exception 'Écris une présentation du groupe (10 caractères minimum).'; end if;
  if char_length(trim(coalesce(p_motivation, ''))) < 10 then raise exception 'Explique un peu plus tes raisons (10 caractères minimum).'; end if;
  insert into public.mgroup_requests (user_id, nom, prenoms, ministere, name, description, motivation, invitees)
  values (auth.uid(), left(trim(p_nom), 80), left(trim(p_prenoms), 120),
          coalesce(nullif(left(trim(p_ministere), 120), ''), 'Enfant de Dieu'),
          left(trim(p_name), 80), left(coalesce(trim(p_desc), ''), 300), left(trim(p_motivation), 2000),
          coalesce(p_invitees[1:50], '{}'))
  returning id into rid;
  perform private.notify_admins('groups', 'admin',
    private.pname(auth.uid()) || ' demande la création du groupe « ' || left(trim(p_name), 80) || ' ». Ouvre Administration › Groupes.', auth.uid());
  return rid;
end $$;

create or replace function public.create_mgroup(gname text, gdesc text, invitees uuid[])
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare gid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if not (public.is_super() or public.has_perm('groups')) then
    raise exception 'La création d''un groupe doit être validée par un administrateur. Fais une demande.';
  end if;
  if char_length(trim(coalesce(gdesc, ''))) < 10 then raise exception 'Écris une présentation du groupe (10 caractères minimum).'; end if;
  if (select count(*) from public.mgroups where owner_id = auth.uid()) >= 20 then raise exception 'Tu as déjà créé 20 groupes.'; end if;
  insert into public.mgroups (name, description, owner_id) values (left(trim(gname), 80), left(coalesce(trim(gdesc), ''), 300), auth.uid()) returning id into gid;
  insert into public.mgroup_members (group_id, user_id, role, status, invited_by) values (gid, auth.uid(), 'admin', 'joined', auth.uid());
  perform public.mgroup_invite_internal(gid, coalesce(invitees, '{}'));
  return gid;
end $$;

create or replace function public.update_mgroup(gid uuid, gname text, gdesc text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  if char_length(trim(coalesce(gdesc, ''))) < 10 then raise exception 'Écris une présentation du groupe (10 caractères minimum).'; end if;
  update public.mgroups set name = left(trim(gname), 80), description = left(coalesce(trim(gdesc), ''), 300) where id = gid;
end $$;

-- 3) Liste de TOUS les groupes pour le Fondateur et les admins « groups » : nom, présentation,
--    créateur, motivation de la demande, nombre de membres, dates. Jamais les messages ni la liste des membres.
create or replace function public.admin_list_mgroups()
returns setof jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $$
begin
  if not (public.is_super() or public.has_perm('groups')) then raise exception 'Action non autorisée.'; end if;
  return query
  select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'created_at', g.created_at, 'last_at', g.last_at,
      'owner', private.pname(g.owner_id),
      'motivation', (select r.motivation from public.mgroup_requests r where r.group_id = g.id order by r.created_at desc limit 1),
      'members', (select count(*) from public.mgroup_members x where x.group_id = g.id and x.status = 'joined'),
      'warn_at', g.warn_at, 'warn_reason', g.warn_reason, 'warn_by', private.pname(g.warn_by),
      'i_am_member', exists (select 1 from public.mgroup_members x where x.group_id = g.id and x.user_id = auth.uid() and x.status = 'joined'))
  from public.mgroups g
  order by g.created_at desc;
end $$;

-- 4) Alerte avant suppression : d'abord prévenir le créateur et les membres ; l'alerte peut être retirée.
alter table public.mgroups add column if not exists warn_at timestamptz;
alter table public.mgroups add column if not exists warn_reason text;
alter table public.mgroups add column if not exists warn_by uuid references public.profiles(id) on delete set null;

create or replace function public.admin_warn_mgroup(gid uuid, p_reason text)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare gname text; gown uuid;
begin
  if not (public.is_super() or public.has_perm('groups')) then raise exception 'Action non autorisée.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Indique le motif de l''alerte.'; end if;
  select name, owner_id into gname, gown from public.mgroups where id = gid;
  if gname is null then raise exception 'Groupe introuvable.'; end if;
  update public.mgroups set warn_at = now(), warn_reason = left(trim(p_reason), 500), warn_by = auth.uid() where id = gid;
  insert into public.notifications (user_id, kind, body, other_id)
    select m.user_id, 'mgroup',
      case when m.user_id = gown then 'Ton groupe « ' else 'Le groupe « ' end || gname || ' » risque d''être supprimé prochainement par l''administration de l''École. Motif : ' || left(trim(p_reason), 500),
      auth.uid()
    from public.mgroup_members m where m.group_id = gid and m.status = 'joined' and m.user_id <> auth.uid();
end $$;

create or replace function public.admin_cancel_warn_mgroup(gid uuid)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare gname text;
begin
  if not (public.is_super() or public.has_perm('groups')) then raise exception 'Action non autorisée.'; end if;
  select name into gname from public.mgroups where id = gid and warn_at is not null;
  if gname is null then return; end if;
  update public.mgroups set warn_at = null, warn_reason = null, warn_by = null where id = gid;
  insert into public.notifications (user_id, kind, body, other_id)
    select m.user_id, 'mgroup', 'Bonne nouvelle : l''alerte de suppression du groupe « ' || gname || ' » a été retirée. Le groupe continue.', auth.uid()
    from public.mgroup_members m where m.group_id = gid and m.status = 'joined' and m.user_id <> auth.uid();
end $$;

-- 5) Suppression en cas de force majeure (sans être membre). Les membres sont prévenus avec le motif.
create or replace function public.admin_delete_mgroup(gid uuid, p_reason text)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare gname text; msg text;
begin
  if not (public.is_super() or public.has_perm('groups')) then raise exception 'Action non autorisée.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Indique le motif de la suppression.'; end if;
  select name into gname from public.mgroups where id = gid;
  if gname is null then raise exception 'Groupe introuvable.'; end if;
  if not exists (select 1 from public.mgroups where id = gid and warn_at is not null) then
    raise exception 'Préviens d''abord le groupe avec une alerte de suppression.';
  end if;
  msg := 'Le groupe « ' || gname || ' » a été supprimé par l''administration de l''École (cas de force majeure). Motif : ' || left(trim(p_reason), 500);
  insert into public.notifications (user_id, kind, body, other_id)
    select m.user_id, 'mgroup', msg, auth.uid() from public.mgroup_members m where m.group_id = gid and m.user_id <> auth.uid();
  delete from public.mgroups where id = gid;
end $$;

revoke all on function public.admin_list_mgroups() from public, anon;
revoke all on function public.admin_delete_mgroup(uuid, text) from public, anon;
grant execute on function public.admin_list_mgroups() to authenticated;
grant execute on function public.admin_delete_mgroup(uuid, text) to authenticated;
revoke all on function public.admin_warn_mgroup(uuid, text) from public, anon;
revoke all on function public.admin_cancel_warn_mgroup(uuid) from public, anon;
grant execute on function public.admin_warn_mgroup(uuid, text) to authenticated;
grant execute on function public.admin_cancel_warn_mgroup(uuid) to authenticated;

-- 6) Les membres voient l'alerte dans leur groupe.
create or replace function public.get_my_mgroups()
returns setof jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'owner_id', g.owner_id, 'created_at', g.created_at, 'last_at', g.last_at,
      'status', mm.status, 'role', mm.role, 'invited_by', public.my_name_of(mm.invited_by),
      'warn_at', g.warn_at, 'warn_reason', g.warn_reason,
      'members', (select count(*) from public.mgroup_members x where x.group_id = g.id and x.status = 'joined'),
      'unread', case when mm.status = 'joined' then (select count(*) from public.mgroup_messages m where m.group_id = g.id and m.created_at > mm.last_read_at and m.sender_id is distinct from auth.uid() and not m.deleted_all) else 0 end,
      'last', (select jsonb_build_object('body', case when m.deleted_all then '' else m.body end, 'att', m.attachments->0, 'mine', m.sender_id = auth.uid(),
                 'who', (select p.prenoms from public.profiles p where p.id = m.sender_id), 'at', m.created_at)
                 from public.mgroup_messages m where m.group_id = g.id and mm.status = 'joined' and not (auth.uid() = any (m.hidden_for)) order by m.created_at desc limit 1))
  from public.mgroup_members mm join public.mgroups g on g.id = mm.group_id
  where mm.user_id = auth.uid() and public.is_approved()
  order by mm.status = 'invited' desc, g.last_at desc
$$;
