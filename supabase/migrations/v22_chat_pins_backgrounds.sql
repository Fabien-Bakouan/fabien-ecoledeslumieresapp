-- v22 : épingler des discussions privées + photos de fond des discussions.
-- 1) chat_pins : chaque membre épingle ses discussions privées (la dernière épinglée en premier).
create table if not exists public.chat_pins (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  other_id uuid not null references public.profiles(id) on delete cascade,
  pinned_at timestamptz not null default now(),
  primary key (user_id, other_id)
);
alter table public.chat_pins enable row level security;
drop policy if exists chat_pins_own on public.chat_pins;
create policy chat_pins_own on public.chat_pins for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_approved());
revoke all on public.chat_pins from anon;
grant select, insert, delete on public.chat_pins to authenticated;

-- 2) chat_backgrounds : photo de fond PERSONNELLE (vue seulement par son auteur), pour une discussion
--    privée (kind 'dm', target = id de l'autre), un groupe ('mgroup', id du groupe) ou une commission ('group', id).
--    Les images sont dans le stockage avatars, dossier <id du membre>/bg-....
create table if not exists public.chat_backgrounds (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('dm', 'mgroup', 'group')),
  target text not null,
  path text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, target)
);
alter table public.chat_backgrounds enable row level security;
drop policy if exists chat_bg_own on public.chat_backgrounds;
create policy chat_bg_own on public.chat_backgrounds for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_approved() and path like auth.uid()::text || '/%');
revoke all on public.chat_backgrounds from anon;
grant select, insert, update, delete on public.chat_backgrounds to authenticated;

-- 3) photo de fond COMMUNE d'un groupe ou d'une commission (vue par tous les membres).
alter table public.mgroups add column if not exists bg_path text;
alter table public.commissions add column if not exists bg_path text;

create or replace function public.get_chat_background(p_kind text, p_target text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare mine text; shared text; can boolean := false;
begin
  if not public.is_approved() then return null; end if;
  select path into mine from public.chat_backgrounds where user_id = auth.uid() and kind = p_kind and target = p_target;
  if p_kind = 'group' and public.can_read_commission(p_target) then
    select bg_path into shared from public.commissions where id = p_target;
    can := public.can_manage_commission(p_target);
  elsif p_kind = 'mgroup' and p_target ~ '^[0-9a-f-]{36}$' and public.is_mgroup_member(p_target::uuid) then
    select bg_path into shared from public.mgroups where id = p_target::uuid;
    can := public.can_moderate_mgroup(p_target::uuid);
  end if;
  return jsonb_build_object('mine', mine, 'shared', shared, 'can_shared', can);
end $$;

create or replace function public.set_shared_background(p_kind text, p_target text, p_path text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_path is not null and p_path not like auth.uid()::text || '/bg-%' then raise exception 'Fichier non autorisé.'; end if;
  if p_kind = 'group' then
    if not public.can_manage_commission(p_target) then raise exception 'Action non autorisée.'; end if;
    update public.commissions set bg_path = p_path where id = p_target;
  elsif p_kind = 'mgroup' then
    if not public.can_moderate_mgroup(p_target::uuid) then raise exception 'Action non autorisée.'; end if;
    update public.mgroups set bg_path = p_path where id = p_target::uuid;
  else
    raise exception 'Type inconnu.';
  end if;
end $$;

revoke all on function public.get_chat_background(text, text) from public, anon;
revoke all on function public.set_shared_background(text, text, text) from public, anon;
grant execute on function public.get_chat_background(text, text) to authenticated;
grant execute on function public.set_shared_background(text, text, text) to authenticated;
