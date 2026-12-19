-- v26 : groupes à plusieurs administrateurs (créateur protégé) + sous-responsables de commission

-- ===== Groupes =====
-- Seul le créateur (owner_id) peut retirer ou révoquer un administrateur.
-- Personne ne peut toucher au créateur. Les autres administrateurs gèrent les membres simples
-- et peuvent nommer de nouveaux administrateurs.
create or replace function public.manage_mgroup_member(gid uuid, uid uuid, action text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_owner uuid; v_target_role text; v_is_owner boolean;
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  if uid = auth.uid() then raise exception 'Utilise « Quitter le groupe ».'; end if;
  select owner_id into v_owner from public.mgroups where id = gid;
  v_is_owner := v_owner = auth.uid();
  if uid = v_owner then raise exception 'Le créateur du groupe ne peut pas être retiré ni perdre ses droits.'; end if;
  select role into v_target_role from public.mgroup_members where group_id = gid and user_id = uid;
  if v_target_role = 'admin' and not v_is_owner and action in ('remove', 'member') then
    raise exception 'Seul le créateur du groupe peut retirer un administrateur ou révoquer ses droits.';
  end if;
  if action = 'remove' then delete from public.mgroup_members where group_id = gid and user_id = uid;
  elsif action = 'admin' then update public.mgroup_members set role = 'admin' where group_id = gid and user_id = uid and status = 'joined';
  elsif action = 'member' then update public.mgroup_members set role = 'member' where group_id = gid and user_id = uid;
  else raise exception 'Action inconnue.'; end if;
end $$;

-- Seul le créateur supprime le groupe (le Fondateur garde sa procédure d'alerte, admin_delete_mgroup).
create or replace function public.delete_mgroup(gid uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.mgroups where id = gid and owner_id = auth.uid()) then
    raise exception 'Seul le créateur du groupe peut le supprimer.'; end if;
  delete from public.mgroups where id = gid;
end $$;

-- Si le créateur quitte le groupe, le rôle de créateur passe à l'administrateur le plus ancien.
create or replace function public.leave_mgroup(gid uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.mgroup_members where group_id = gid and user_id = auth.uid();
  if not exists (select 1 from public.mgroup_members where group_id = gid and role = 'admin' and status = 'joined') then
    update public.mgroup_members set role = 'admin' where (group_id, user_id) = (select group_id, user_id from public.mgroup_members where group_id = gid and status = 'joined' order by created_at limit 1);
  end if;
  if not exists (select 1 from public.mgroup_members where group_id = gid and status = 'joined') then
    delete from public.mgroups where id = gid; return;
  end if;
  if exists (select 1 from public.mgroups where id = gid and owner_id = auth.uid()) then
    update public.mgroups set owner_id = (select user_id from public.mgroup_members where group_id = gid and role = 'admin' and status = 'joined' order by created_at limit 1)
      where id = gid;
  end if;
end $$;

-- ===== Commissions =====
alter table public.commission_members add column if not exists role text not null default 'member';
do $$ begin
  alter table public.commission_members add constraint commission_members_role_chk check (role in ('member', 'sub'));
exception when duplicate_object then null; end $$;

-- Responsable en titre (ou Fondateur / droit commissions) : peut nommer et révoquer les sous-responsables.
create or replace function public.can_lead_commission(cid text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_super() or public.has_perm('commissions')
      or exists (select 1 from public.commissions c where c.id = cid and c.leader_id = auth.uid())
$$;

-- Gérer la commission : responsable + sous-responsables (+ Fondateur / droit commissions).
create or replace function public.can_manage_commission(cid text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.can_lead_commission(cid)
      or exists (select 1 from public.commission_members m where m.commission_id = cid and m.user_id = auth.uid() and m.status = 'approved' and m.role = 'sub')
$$;

create or replace function public.set_commission_sub(cid text, uid uuid, p_on boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_lead_commission(cid) then
    raise exception 'Seul le responsable de la commission ou le Fondateur peut nommer ou révoquer un sous-responsable.'; end if;
  if exists (select 1 from public.commissions where id = cid and leader_id = uid) then
    raise exception 'Cette personne est déjà responsable de la commission.'; end if;
  if not exists (select 1 from public.commission_members where commission_id = cid and user_id = uid and status = 'approved') then
    raise exception 'Cette personne doit d''abord être membre de la commission.'; end if;
  update public.commission_members set role = case when p_on then 'sub' else 'member' end where commission_id = cid and user_id = uid;
end $$;
revoke execute on function public.set_commission_sub(text, uuid, boolean) from anon;
revoke execute on function public.can_lead_commission(text) from anon;

-- Un sous-responsable ne peut retirer ni le responsable ni un autre sous-responsable.
create or replace function public.remove_commission_member(cid text, uid uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  if not public.can_lead_commission(cid) then
    if exists (select 1 from public.commissions where id = cid and leader_id = uid) then
      raise exception 'Seul le Fondateur peut retirer le responsable de la commission.'; end if;
    if exists (select 1 from public.commission_members where commission_id = cid and user_id = uid and role = 'sub') then
      raise exception 'Seul le responsable de la commission peut retirer un sous-responsable.'; end if;
  end if;
  -- Le responsable ne peut être retiré que par le Fondateur ou le droit commissions
  if exists (select 1 from public.commissions where id = cid and leader_id = uid)
     and not (public.is_super() or public.has_perm('commissions')) then
    raise exception 'Seul le Fondateur peut retirer le responsable de la commission.'; end if;
  delete from public.commission_members where commission_id = cid and user_id = uid;
  update public.commissions set leader_id = null where id = cid and leader_id = uid;
end $$;

-- Le nouveau responsable n'est plus sous-responsable.
create or replace function public.set_commission_leader(cid text, uid uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not (public.is_super() or public.has_perm('commissions')) then raise exception 'action non autorisée'; end if;
  if uid is not null then
    if not exists (select 1 from public.profiles where id = uid and status = 'approved') then raise exception 'Membre invalide.'; end if;
    insert into public.commission_members (commission_id, user_id, status, role) values (cid, uid, 'approved', 'member')
      on conflict (commission_id, user_id) do update set status = 'approved', role = 'member';
  end if;
  update public.commissions set leader_id = uid where id = cid;
end $$;

create or replace function public.get_commission_members(cid text)
returns setof jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_read_commission(cid) then return; end if;
  return query
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'prenoms', p.prenoms,
    'leader', exists (select 1 from public.commissions c where c.id = cid and c.leader_id = p.id),
    'sub', m.role = 'sub',
    'photo_path', case when public.can_see(p.visibility,'photo',p.id) then p.photo_path end))
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.commission_id = cid and m.status = 'approved' and p.status = 'approved'
  order by lower(p.nom), lower(p.prenoms);
end $$;

create or replace function public.get_commission_meta()
returns setof jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_approved() then return; end if;
  return query select jsonb_build_object('id', c.id, 'announce_only', c.announce_only, 'leader_id', c.leader_id,
    'leader', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = c.leader_id),
    'can_manage', public.can_manage_commission(c.id), 'can_lead', public.can_lead_commission(c.id),
    'can_read', public.can_read_commission(c.id)) from public.commissions c;
end $$;
