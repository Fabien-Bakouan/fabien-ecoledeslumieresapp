-- Mise à jour v4 (étape 2) : espace méditation personnel, partage, surlignages dans la Bible. N'efface rien.

create table if not exists public.meditations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meditations_owner on public.meditations (owner_id, updated_at desc);
create table if not exists public.meditation_shares (
  meditation_id uuid not null references public.meditations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meditation_id, user_id)
);
create index if not exists meditation_shares_user on public.meditation_shares (user_id);

create or replace function public.is_med_owner(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meditations where id = mid and owner_id = auth.uid())
$$;
create or replace function public.med_shared_with_me(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meditation_shares where meditation_id = mid and user_id = auth.uid())
$$;

alter table public.meditations enable row level security;
alter table public.meditation_shares enable row level security;
drop policy if exists med_read on public.meditations;
create policy med_read on public.meditations for select to authenticated
  using (public.is_approved() and (owner_id = auth.uid() or public.med_shared_with_me(id)));
drop policy if exists med_insert on public.meditations;
create policy med_insert on public.meditations for insert to authenticated with check (public.is_approved() and owner_id = auth.uid());
drop policy if exists med_update on public.meditations;
create policy med_update on public.meditations for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists med_delete on public.meditations;
create policy med_delete on public.meditations for delete to authenticated using (owner_id = auth.uid());
drop policy if exists mshare_read on public.meditation_shares;
create policy mshare_read on public.meditation_shares for select to authenticated using (user_id = auth.uid() or public.is_med_owner(meditation_id));
drop policy if exists mshare_delete on public.meditation_shares;
create policy mshare_delete on public.meditation_shares for delete to authenticated using (user_id = auth.uid() or public.is_med_owner(meditation_id));

-- Partager une méditation : ajoute les personnes et les prévient
create or replace function public.share_meditation(mid uuid, users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare t text; who text; n int;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  select title into t from public.meditations where id = mid and owner_id = auth.uid();
  if not found then raise exception 'Méditation introuvable.'; end if;
  select trim(prenoms || ' ' || nom) into who from public.profiles where id = auth.uid();
  with ins as (
    insert into public.meditation_shares (meditation_id, user_id)
    select mid, u from unnest(users) u
     where u <> auth.uid() and exists (select 1 from public.profiles p where p.id = u and p.status = 'approved')
    on conflict do nothing returning user_id)
  insert into public.notifications (user_id, kind, body, other_id)
    select user_id, 'meditation', who || ' a partagé une méditation avec toi : « ' || coalesce(nullif(t, ''), 'Sans titre') || ' ».', auth.uid() from ins;
  get diagnostics n = row_count;
  return n;
end $$;

-- Surlignages personnels dans la Bible
create table if not exists public.bible_highlights (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  version text not null check (version in ('lsg', 'kjv')),
  book smallint not null check (book between 1 and 66),
  chapter smallint not null check (chapter between 1 and 150),
  verse smallint not null check (verse between 1 and 176),
  color text not null check (color in ('hl-yellow', 'hl-green', 'hl-blue', 'hl-pink', 'hl-orange')),
  created_at timestamptz not null default now(),
  primary key (user_id, version, book, chapter, verse)
);
alter table public.bible_highlights enable row level security;
drop policy if exists hl_own on public.bible_highlights;
create policy hl_own on public.bible_highlights for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_approved());
