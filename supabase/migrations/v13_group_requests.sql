create table if not exists public.mgroup_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 80),
  prenoms text not null check (char_length(prenoms) between 1 and 120),
  ministere text not null default 'Enfant de Dieu' check (char_length(ministere) between 1 and 120),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  motivation text not null check (char_length(motivation) between 10 and 2000),
  invitees uuid[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reply text check (char_length(reply) <= 1000),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  group_id uuid references public.mgroups(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists mgroup_requests_user_idx on public.mgroup_requests(user_id);
create index if not exists mgroup_requests_status_idx on public.mgroup_requests(status);
alter table public.mgroup_requests enable row level security;
revoke all on public.mgroup_requests from anon, public;
grant select on public.mgroup_requests to authenticated;
drop policy if exists mgroup_requests_select on public.mgroup_requests;
create policy mgroup_requests_select on public.mgroup_requests for select to authenticated
  using (user_id = auth.uid() or public.is_super() or public.has_perm('groups'));

create or replace function public.create_mgroup(gname text, gdesc text, invitees uuid[])
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare gid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if not (public.is_super() or public.has_perm('groups')) then
    raise exception 'La création d''un groupe doit être validée par un administrateur. Fais une demande.';
  end if;
  if (select count(*) from public.mgroups where owner_id = auth.uid()) >= 20 then raise exception 'Tu as déjà créé 20 groupes.'; end if;
  insert into public.mgroups (name, description, owner_id) values (left(trim(gname), 80), left(coalesce(trim(gdesc), ''), 300), auth.uid()) returning id into gid;
  insert into public.mgroup_members (group_id, user_id, role, status, invited_by) values (gid, auth.uid(), 'admin', 'joined', auth.uid());
  perform public.mgroup_invite_internal(gid, coalesce(invitees, '{}'));
  return gid;
end $function$;

create or replace function public.request_mgroup(p_nom text, p_prenoms text, p_ministere text, p_name text, p_desc text, p_motivation text, p_invitees uuid[])
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare rid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if (select count(*) from public.mgroup_requests where user_id = auth.uid() and status = 'pending') >= 3 then
    raise exception 'Tu as déjà 3 demandes en attente. Attends la réponse des administrateurs.';
  end if;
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
end $function$;

create or replace function public.decide_mgroup_request(p_id uuid, p_ok boolean, p_reply text)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare r public.mgroup_requests; gid uuid; msg text;
begin
  if not (public.is_super() or public.has_perm('groups')) then raise exception 'action non autorisée'; end if;
  select * into r from public.mgroup_requests where id = p_id for update;
  if not found then raise exception 'Demande introuvable'; end if;
  if r.status <> 'pending' then raise exception 'Cette demande a déjà été traitée.'; end if;
  if p_ok then
    insert into public.mgroups (name, description, owner_id) values (r.name, r.description, r.user_id) returning id into gid;
    insert into public.mgroup_members (group_id, user_id, role, status, invited_by) values (gid, r.user_id, 'admin', 'joined', r.user_id);
    insert into public.mgroup_members (group_id, user_id, invited_by)
      select gid, u, r.user_id from unnest(r.invitees) u
       where u <> r.user_id and exists (select 1 from public.profiles p where p.id = u and p.status = 'approved')
      on conflict do nothing;
    insert into public.notifications (user_id, kind, body, other_id)
      select m.user_id, 'mgroup', private.pname(r.user_id) || ' t''invite dans le groupe « ' || r.name || ' ». Ouvre « Mes groupes » pour répondre.', r.user_id
        from public.mgroup_members m where m.group_id = gid and m.user_id <> r.user_id;
    msg := 'Ta demande de groupe « ' || r.name || ' » est acceptée : le groupe est créé.';
  else
    msg := 'Ta demande de groupe « ' || r.name || ' » n''a pas été acceptée.';
  end if;
  if nullif(trim(coalesce(p_reply, '')), '') is not null then msg := msg || ' Message : « ' || left(trim(p_reply), 1000) || ' »'; end if;
  update public.mgroup_requests set status = case when p_ok then 'approved' else 'rejected' end,
    reply = nullif(left(trim(coalesce(p_reply, '')), 1000), ''), decided_by = auth.uid(), decided_at = now(), group_id = gid
   where id = p_id;
  insert into public.notifications (user_id, kind, body, other_id) values (r.user_id, 'mgroup', msg, auth.uid());
  return gid;
end $function$;

create or replace function public.get_mgroup_requests()
 returns setof public.mgroup_requests language sql stable security definer set search_path to 'public'
as $function$
  select * from public.mgroup_requests
   where user_id = auth.uid() or public.is_super() or public.has_perm('groups')
   order by created_at desc limit 200;
$function$;

revoke all on function public.request_mgroup(text,text,text,text,text,text,uuid[]) from public, anon;
revoke all on function public.decide_mgroup_request(uuid,boolean,text) from public, anon;
revoke all on function public.get_mgroup_requests() from public, anon;
revoke all on function public.create_mgroup(text,text,uuid[]) from public, anon;
grant execute on function public.request_mgroup(text,text,text,text,text,text,uuid[]) to authenticated;
grant execute on function public.decide_mgroup_request(uuid,boolean,text) to authenticated;
grant execute on function public.get_mgroup_requests() to authenticated;
grant execute on function public.create_mgroup(text,text,uuid[]) to authenticated;
