-- Mise à jour v5 (étape 3) : enseignements et prédications, louange et adoration. N'efface rien.
create table if not exists public.teachings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  speaker text not null default '' check (char_length(speaker) <= 120),
  preached_on date,
  published_at timestamptz not null default now(),
  body text not null default '' check (char_length(body) <= 100000),
  attachments jsonb not null default '[]'::jsonb,
  link text check (link is null or link ~ '^https://'),
  allow_download boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  artist text not null default '' check (char_length(artist) <= 120),
  lyrics text not null default '' check (char_length(lyrics) <= 30000),
  attachments jsonb not null default '[]'::jsonb,
  link text check (link is null or link ~ '^https://'),
  allow_download boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.teachings enable row level security;
alter table public.songs enable row level security;
create policy teach_read on public.teachings for select to authenticated using (public.is_approved());
create policy teach_write on public.teachings for all to authenticated using (public.has_perm('teachings')) with check (public.has_perm('teachings'));
create policy song_read on public.songs for select to authenticated using (public.is_approved());
create policy song_write on public.songs for all to authenticated using (public.has_perm('worship')) with check (public.has_perm('worship'));
