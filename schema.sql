-- =====================================================================
--  École des Lumières : schéma de la base de données (Supabase / Postgres)
--  À coller UNE SEULE FOIS dans Supabase > SQL Editor > New query > Run.
--  Ce fichier ne contient aucune donnée personnelle.
-- =====================================================================

-- ---------- 1. Profils ----------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'member' check (role in ('member','admin')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  nom text not null default '',
  prenoms text not null default '',
  photo_path text,
  birth_date date,
  nationality text,
  residence_country text,
  contact1_dial text, contact1_number text, contact1_whatsapp boolean not null default false,
  contact2_dial text, contact2_number text, contact2_whatsapp boolean not null default false,
  profession_type text not null default 'sans' check (profession_type in ('etudiant','emploi','sans')),
  profession text,
  etudes text,
  etudes_none boolean not null default false,
  born_again text check (born_again in ('oui','non')),
  ministere text,
  service_eglise text,
  service_societe text,
  about text,
  is_super boolean not null default false,
  permissions jsonb not null default '{}'::jsonb,
  visibility jsonb not null default '{"photo":true,"birth_date":false,"nationality":true,"residence":true,"contacts":false,"profession":true,"etudes":true,"born_again":true,"ministere":true,"service_eglise":true,"service_societe":true,"about":true}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint about_len check (about is null or char_length(about) <= 1000)
);

-- ---------- 2. Fonctions utilitaires --------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved')
$$;

-- L'administrateur principal (toi) : un seul, désigné uniquement par SQL.
create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_super and role = 'admin' and status = 'approved')
$$;

-- Droit précis : l'admin principal a tout ; un autre admin n'a que ce que tu lui as donné.
-- Droits : members_approve, members_edit, meetings, announcements, commissions, prayers, settings
create or replace function public.has_perm(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and status = 'approved'
                   and (is_super or coalesce((permissions->>k)::boolean, false)))
$$;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved')
$$;

-- ---------- 3. Création automatique du profil à l'inscription -------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, nom, prenoms)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data->>'nom', ''), 80),
    left(coalesce(new.raw_user_meta_data->>'prenoms', ''), 120)
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 4. Protection des droits ---------------------------------
-- Un membre ne peut ni se promouvoir ni s'approuver. Un admin non principal ne peut ni
-- changer les rôles ni les droits. Personne (même toi) ne peut créer un second admin principal
-- depuis l'application : seul l'éditeur SQL le peut (auth.uid() est alors nul).
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then
    new.is_super := old.is_super;
    new.email := old.email;
    if not public.is_super() then
      new.role := old.role;
      if coalesce(current_setting('app.perm_ok', true), '') <> '1' then new.permissions := old.permissions; end if;
      if coalesce(current_setting('app.status_ok', true), '') <> '1' then new.status := old.status; end if;
    elsif old.is_super then
      new.role := old.role; new.status := old.status;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile_trg on public.profiles;
create trigger protect_profile_trg before update on public.profiles
  for each row execute function public.protect_profile();

-- ---------- 5. Autres tables ---------------------------------------
create table if not exists public.settings (
  key text primary key,
  value text not null default ''
);
insert into public.settings (key, value) values ('whatsapp_link',''), ('weekly_meet_link','')
  on conflict do nothing;

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 5000),
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text,
  starts_at timestamptz not null,
  duration_minutes integer check (duration_minutes is null or duration_minutes between 5 and 1440),
  types text[] not null default '{}',
  speaker text,
  link text,
  notes text,
  created_at timestamptz not null default now(),
  constraint meeting_types_ok check (types <@ array['enseignement','exhortation','exercices','priere','adoration']::text[])
);

create table if not exists public.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  anonymous boolean not null default false,
  status text not null default 'open' check (status in ('open','answered')),
  created_at timestamptz not null default now()
);

create table if not exists public.commissions (
  id text primary key,
  name text not null,
  description text not null default '',
  position integer not null default 0
);
insert into public.commissions (id, name, description, position) values
  ('adorateurs',   'Adorateurs',                  'Ceux qui conduisent et soutiennent les moments d''adoration.', 1),
  ('predicateurs', 'Prédicateurs et Enseignants', 'Ceux qui reçoivent un appel à enseigner et à prêcher la Parole.', 2),
  ('intercesseurs','Intercesseurs',               'Ceux qui portent les sujets de prière de l''École devant le Seigneur.', 3),
  ('benevoles',    'Bénévoles',                   'Ceux qui servent dans l''organisation et la logistique de l''École.', 4)
  on conflict do nothing;

create table if not exists public.commission_members (
  commission_id text not null references public.commissions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved')),
  created_at timestamptz not null default now(),
  primary key (commission_id, user_id)
);

create or replace function public.is_intercessor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.commission_members
                 where commission_id = 'intercesseurs' and user_id = auth.uid() and status = 'approved')
$$;

-- ---------- 6. Sécurité par ligne (RLS) ------------------------------
alter table public.profiles            enable row level security;
alter table public.settings            enable row level security;
alter table public.announcements       enable row level security;
alter table public.meetings            enable row level security;
alter table public.prayer_requests     enable row level security;
alter table public.commissions         enable row level security;
alter table public.commission_members  enable row level security;

-- profils : chacun lit/modifie le sien ; l'admin lit/modifie tout.
-- (les autres membres passent par get_directory(), qui masque ce qui est privé)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_perm('members_edit') or public.has_perm('members_approve'));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_perm('members_edit'))
  with check (id = auth.uid() or public.has_perm('members_edit'));

-- réglages, annonces, réunions, commissions : lecture pour les membres approuvés, écriture admin
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (public.is_approved());
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated using (public.has_perm('settings')) with check (public.has_perm('settings'));

drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select to authenticated using (public.is_approved());
drop policy if exists ann_write on public.announcements;
create policy ann_write on public.announcements for all to authenticated using (public.has_perm('announcements')) with check (public.has_perm('announcements'));

drop policy if exists meet_read on public.meetings;
create policy meet_read on public.meetings for select to authenticated using (public.is_approved());
drop policy if exists meet_write on public.meetings;
create policy meet_write on public.meetings for all to authenticated using (public.has_perm('meetings')) with check (public.has_perm('meetings'));

drop policy if exists comm_read on public.commissions;
create policy comm_read on public.commissions for select to authenticated using (public.is_approved());
drop policy if exists comm_write on public.commissions;
create policy comm_write on public.commissions for all to authenticated using (public.is_super()) with check (public.is_super());

-- demandes d'adhésion aux commissions
drop policy if exists cm_select on public.commission_members;
create policy cm_select on public.commission_members for select to authenticated
  using (user_id = auth.uid() or public.has_perm('commissions'));
drop policy if exists cm_insert on public.commission_members;
create policy cm_insert on public.commission_members for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and public.is_approved());
drop policy if exists cm_update on public.commission_members;
create policy cm_update on public.commission_members for update to authenticated
  using (public.has_perm('commissions')) with check (public.has_perm('commissions'));
drop policy if exists cm_delete on public.commission_members;
create policy cm_delete on public.commission_members for delete to authenticated
  using (user_id = auth.uid() or public.has_perm('commissions'));

-- sujets de prière : l'auteur voit les siens ; les autres passent par get_prayer_requests()
drop policy if exists pr_select on public.prayer_requests;
create policy pr_select on public.prayer_requests for select to authenticated using (author_id = auth.uid());
drop policy if exists pr_insert on public.prayer_requests;
create policy pr_insert on public.prayer_requests for insert to authenticated
  with check (author_id = auth.uid() and public.is_approved());
drop policy if exists pr_delete on public.prayer_requests;
create policy pr_delete on public.prayer_requests for delete to authenticated
  using (author_id = auth.uid() or public.has_perm('prayers'));

-- ---------- 7. Fonctions appelées par l'application -----------------
create or replace function public.can_see(vis jsonb, k text, owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = owner or public.has_perm('members_edit') or coalesce((vis->>k)::boolean, false)
$$;

-- Annuaire : renvoie chaque membre en masquant ce qu'il a choisi de ne pas partager.
create or replace function public.get_directory() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'role', p.role, 'is_super', p.is_super, 'created_at', p.created_at,
    'photo_path',      case when public.can_see(p.visibility,'photo',p.id)          then p.photo_path end,
    'birth_date',      case when public.can_see(p.visibility,'birth_date',p.id)     then p.birth_date end,
    'nationality',     case when public.can_see(p.visibility,'nationality',p.id)    then p.nationality end,
    'residence_country', case when public.can_see(p.visibility,'residence',p.id)    then p.residence_country end,
    'contacts',        case when public.can_see(p.visibility,'contacts',p.id) then
        (select nullif(jsonb_agg(c), '[]'::jsonb) from (
           select jsonb_build_object('dial', p.contact1_dial, 'number', p.contact1_number, 'whatsapp', p.contact1_whatsapp) c
             where coalesce(p.contact1_number,'') <> ''
           union all
           select jsonb_build_object('dial', p.contact2_dial, 'number', p.contact2_number, 'whatsapp', p.contact2_whatsapp)
             where coalesce(p.contact2_number,'') <> ''
        ) s) end,
    'profession_type', case when public.can_see(p.visibility,'profession',p.id)     then p.profession_type end,
    'profession',      case when public.can_see(p.visibility,'profession',p.id)     then p.profession end,
    'etudes',          case when public.can_see(p.visibility,'etudes',p.id)
                              then case when p.etudes_none then null else p.etudes end end,
    'etudes_none',     case when public.can_see(p.visibility,'etudes',p.id)         then p.etudes_none end,
    'born_again',      case when public.can_see(p.visibility,'born_again',p.id)     then p.born_again end,
    'ministere',       case when public.can_see(p.visibility,'ministere',p.id) then
                              case when coalesce(trim(p.ministere),'') <> '' then p.ministere
                                   when p.born_again = 'oui' then 'Enfant de Dieu'
                                   when p.born_again = 'non' then '(à venir)' end end,
    'service_eglise',  case when public.can_see(p.visibility,'service_eglise',p.id) then
                              case when coalesce(trim(p.service_eglise),'') <> '' then p.service_eglise
                                   when p.born_again = 'oui' then 'Enfant de Dieu' end end,
    'service_societe', case when public.can_see(p.visibility,'service_societe',p.id) then p.service_societe end,
    'about',           case when public.can_see(p.visibility,'about',p.id)          then p.about end,
    'hidden', (select coalesce(jsonb_agg(k), '[]'::jsonb)
                 from unnest(array['photo','birth_date','nationality','residence','contacts','profession','etudes','born_again','ministere','service_eglise','service_societe','about']) k
                where not public.can_see(p.visibility, k, p.id))
  ))
  from public.profiles p
  where p.status = 'approved'
  order by lower(p.nom), lower(p.prenoms);
end $$;

-- Sujets de prière : intercesseurs et admins voient tout ; chacun voit les siens.
-- Pour un sujet anonyme, le nom de l'auteur n'est montré qu'à l'auteur lui-même.
create or replace function public.get_prayer_requests() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  select jsonb_build_object(
    'id', r.id, 'content', r.content, 'anonymous', r.anonymous, 'status', r.status,
    'created_at', r.created_at, 'mine', r.author_id = auth.uid(),
    'author', case when r.anonymous and r.author_id <> auth.uid() then null
                   else (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = r.author_id) end
  )
  from public.prayer_requests r
  where r.author_id = auth.uid() or public.has_perm('prayers') or public.is_intercessor()
  order by r.created_at desc;
end $$;

create or replace function public.set_prayer_status(rid uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if new_status not in ('open','answered') then raise exception 'statut invalide'; end if;
  update public.prayer_requests set status = new_status
   where id = rid and (author_id = auth.uid() or public.has_perm('prayers') or public.is_intercessor());
end $$;

-- Membres d'une commission : visibles par ses membres approuvés et par les admins.
create or replace function public.get_commission_members(cid text) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_perm('commissions') or exists (select 1 from public.commission_members
          where commission_id = cid and user_id = auth.uid() and status = 'approved')) then
    return;
  end if;
  return query
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'prenoms', p.prenoms,
    'photo_path', case when public.can_see(p.visibility,'photo',p.id) then p.photo_path end))
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.commission_id = cid and m.status = 'approved' and p.status = 'approved'
  order by lower(p.nom), lower(p.prenoms);
end $$;

-- Demandes d'adhésion en attente (droit commissions), avec les noms.
create or replace function public.get_commission_requests() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('commissions') then return; end if;
  return query
  select jsonb_build_object('commission_id', m.commission_id, 'user_id', m.user_id, 'created_at', m.created_at,
                            'nom', p.nom, 'prenoms', p.prenoms)
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.status = 'pending' order by m.created_at;
end $$;

-- Approuver / refuser une inscription (droit members_approve). Seul l'admin principal
-- peut changer le statut d'un administrateur.
create or replace function public.set_member_status(uid uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if new_status not in ('pending','approved','rejected') then raise exception 'statut invalide'; end if;
  if not public.has_perm('members_approve') then raise exception 'action non autorisée'; end if;
  if uid = auth.uid() then raise exception 'action non autorisée'; end if;
  if not public.is_super() and exists (select 1 from public.profiles where id = uid and (role = 'admin' or is_super)) then
    raise exception 'action non autorisée';
  end if;
  perform set_config('app.status_ok', '1', true);
  update public.profiles set status = new_status where id = uid;
end $$;

-- ---------- 8. Photos de profil (stockage privé) --------------------
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false)
  on conflict (id) do nothing;

drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (public.is_approved() or (storage.foldername(name))[1] = auth.uid()::text));

drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_perm('members_edit')));

drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_perm('members_edit')));

drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_perm('members_edit')));


-- ---------- 9. À propos, documents, dons --------------------------------
create table if not exists public.site_pages (
  key text primary key check (key in ('about')),
  body text not null default '' check (char_length(body) <= 20000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.site_pages (key, body) values ('about',
'L''École des Lumières regroupe des jeunes chrétiens de divers horizons, appelés par Dieu le Père à le servir, à connaître Christ et à marcher dans l''intimité avec le Saint-Esprit, afin de faire connaître au monde le Seigneur Jésus-Christ comme Sauveur et Seigneur de l''humanité.

Nous nous retrouvons chaque samedi, de 21 h à 23 h, sur Google Meet. Des réunions spéciales peuvent avoir lieu un autre jour, à toute heure : le lien est alors partagé dans l''application.

« Que votre lumière brille ainsi devant les hommes. » (Matthieu 5:16)') on conflict do nothing;
alter table public.site_pages enable row level security;
drop policy if exists pages_read on public.site_pages;
create policy pages_read on public.site_pages for select to authenticated using (public.is_approved());
drop policy if exists pages_write on public.site_pages;
create policy pages_write on public.site_pages for all to authenticated using (public.has_perm('about')) with check (public.has_perm('about'));

create table if not exists public.library_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  description text check (description is null or char_length(description) <= 1000),
  kind text not null check (kind in ('file','link')),
  url text, storage_path text, mime text, size_bytes bigint,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint lib_target check ((kind = 'link' and url is not null) or (kind = 'file' and storage_path is not null))
);
alter table public.library_items enable row level security;
drop policy if exists lib_read on public.library_items;
create policy lib_read on public.library_items for select to authenticated using (public.is_approved());
drop policy if exists lib_write on public.library_items;
create policy lib_write on public.library_items for all to authenticated using (public.has_perm('documents')) with check (public.has_perm('documents'));

create table if not exists public.donation_info (
  id integer primary key default 1 check (id = 1),
  message text not null default '' check (char_length(message) <= 5000),
  methods jsonb not null default '[]'::jsonb check (jsonb_typeof(methods) = 'array' and jsonb_array_length(methods) <= 20),
  poster_path text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.donation_info (id) values (1) on conflict do nothing;
create table if not exists public.donation_audit (
  id bigserial primary key,
  changed_by uuid, changed_at timestamptz not null default now(),
  old_data jsonb, new_data jsonb
);
create or replace function public.log_donation_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_by := auth.uid(); new.updated_at := now();
  insert into public.donation_audit (changed_by, old_data, new_data) values (auth.uid(), to_jsonb(old), to_jsonb(new));
  return new;
end $$;
drop trigger if exists donation_audit_trg on public.donation_info;
create trigger donation_audit_trg before update on public.donation_info for each row execute function public.log_donation_change();
alter table public.donation_info enable row level security;
alter table public.donation_audit enable row level security;
drop policy if exists don_read on public.donation_info;
create policy don_read on public.donation_info for select to authenticated using (public.is_approved());
drop policy if exists don_write on public.donation_info;
create policy don_write on public.donation_info for update to authenticated using (public.has_perm('donations')) with check (public.has_perm('donations'));
drop policy if exists don_audit_read on public.donation_audit;
create policy don_audit_read on public.donation_audit for select to authenticated using (public.is_super());

-- Export des membres (droit « export ») : toutes les informations, avec valeurs par défaut calculées.
create table if not exists public.export_audit (
  id bigserial primary key, exported_by uuid, exported_at timestamptz not null default now(), nb integer, fields jsonb
);
alter table public.export_audit enable row level security;
drop policy if exists exp_audit_read on public.export_audit;
create policy exp_audit_read on public.export_audit for select to authenticated using (public.is_super());

create or replace function public.get_members_export() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('export') then return; end if;
  return query
  select jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'email', p.email, 'role', p.role, 'is_super', p.is_super,
    'birth_date', p.birth_date, 'nationality', p.nationality, 'residence_country', p.residence_country,
    'contact1', nullif(trim(coalesce(p.contact1_dial,'') || ' ' || coalesce(p.contact1_number,'')) || case when p.contact1_whatsapp and coalesce(p.contact1_number,'') <> '' then ' (WhatsApp)' else '' end, ''),
    'contact2', nullif(trim(coalesce(p.contact2_dial,'') || ' ' || coalesce(p.contact2_number,'')) || case when p.contact2_whatsapp and coalesce(p.contact2_number,'') <> '' then ' (WhatsApp)' else '' end, ''),
    'profession', case p.profession_type when 'etudiant' then 'Étudiant(e)' when 'emploi' then p.profession else null end,
    'etudes', case when p.etudes_none then 'N''étudie pas encore' else p.etudes end,
    'born_again', case p.born_again when 'oui' then 'Oui' when 'non' then 'Pas encore' else null end,
    'ministere', case when coalesce(trim(p.ministere),'') <> '' then p.ministere when p.born_again = 'oui' then 'Enfant de Dieu' when p.born_again = 'non' then '(à venir)' end,
    'service_eglise', case when coalesce(trim(p.service_eglise),'') <> '' then p.service_eglise when p.born_again = 'oui' then 'Enfant de Dieu' end,
    'service_societe', p.service_societe, 'about', p.about, 'created_at', p.created_at,
    'commissions', (select coalesce(string_agg(c.name, ', ' order by c.position), '') from public.commission_members m join public.commissions c on c.id = m.commission_id where m.user_id = p.id and m.status = 'approved'))
  from public.profiles p where p.status = 'approved'
  order by lower(p.nom), lower(p.prenoms);
end $$;

create or replace function public.log_export(nb integer, fields jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('export') then raise exception 'action non autorisée'; end if;
  insert into public.export_audit (exported_by, nb, fields) values (auth.uid(), nb, fields);
end $$;

-- ---------- 10. Assistance et messages privés de l'équipe ---------------
-- Un échange = un « ticket » entre UN membre et l'équipe. Le membre ne voit jamais
-- quel administrateur lui répond (il voit « L'équipe de l'École »).
-- Visible : par le fondateur (toujours, sans trace) ; par les administrateurs ayant le droit
-- « assistance » tant que personne ne l'a pris en charge ; ensuite seulement par celui qui l'a pris.
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 160),
  status text not null default 'open' check (status in ('open','closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  started_by_admin boolean not null default false,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_admin_msg_at timestamptz,
  member_read_at timestamptz
);
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  from_member boolean not null,
  body text not null default '' check (char_length(body) <= 5000),
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;   -- aucune politique : tout passe par les fonctions
alter table public.support_messages enable row level security;

create or replace function public.can_staff_ticket(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.support_tickets t where t.id = tid and (
    public.is_super()
    or (public.has_perm('assistance') and (t.assigned_to is null or t.assigned_to = auth.uid()))
    or (public.has_perm('messages') and t.assigned_to = auth.uid())))
$$;
create or replace function public.can_access_ticket(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.support_tickets t where t.id = tid and t.member_id = auth.uid()) or public.can_staff_ticket(tid)
$$;
create or replace function public.valid_attachments(att jsonb, prefix text) returns boolean
language sql immutable as $$
  select att is not null and jsonb_typeof(att) = 'array' and jsonb_array_length(att) <= 3
     and not exists (select 1 from jsonb_array_elements(att) a where left(coalesce(a->>'path',''), length(prefix)) <> prefix)
$$;

create or replace function public.open_ticket(subject text, body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if coalesce(trim(subject),'') = '' or coalesce(trim(body),'') = '' then raise exception 'Écris un sujet et un message.'; end if;
  if (select count(*) from public.support_tickets where member_id = auth.uid() and status = 'open') >= 10 then
    raise exception 'Tu as déjà beaucoup de demandes ouvertes. Attends une réponse avant d''en créer d''autres.';
  end if;
  insert into public.support_tickets (member_id, subject) values (auth.uid(), left(trim(subject),160)) returning id into tid;
  insert into public.support_messages (ticket_id, sender_id, from_member, body) values (tid, auth.uid(), true, left(trim(body),5000));
  return tid;
end $$;

create or replace function public.member_reply(tid uuid, body text, attachments jsonb default '[]') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.support_tickets where id = tid and member_id = auth.uid()) then raise exception 'action non autorisée'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'support/' || tid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.support_messages (ticket_id, sender_id, from_member, body, attachments) values (tid, auth.uid(), true, left(coalesce(trim(body),''),5000), coalesce(attachments,'[]'));
  update public.support_tickets set last_message_at = now(), status = 'open', member_read_at = now() where id = tid;
end $$;

create or replace function public.staff_reply(tid uuid, body text, attachments jsonb default '[]') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'support/' || tid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.support_messages (ticket_id, sender_id, from_member, body, attachments) values (tid, auth.uid(), false, left(coalesce(trim(body),''),5000), coalesce(attachments,'[]'));
  update public.support_tickets set last_message_at = now(), last_admin_msg_at = now(), status = 'open',
         assigned_to = case when assigned_to is null and not public.is_super() then auth.uid() else assigned_to end
   where id = tid;
end $$;

create or replace function public.take_ticket(tid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('assistance') or not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set assigned_to = auth.uid() where id = tid and assigned_to is null;
end $$;
create or replace function public.release_ticket(tid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set assigned_to = null where id = tid and (assigned_to = auth.uid() or public.is_super());
end $$;
create or replace function public.set_ticket_status(tid uuid, st text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if st not in ('open','closed') or not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set status = st where id = tid;
end $$;

-- Envoyer une information ou un message privé à des membres choisis (droit « messages »).
create or replace function public.admin_start_thread(recipients uuid[], subject text, body text) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare r uuid; tid uuid; ids uuid[] := '{}';
begin
  if not public.has_perm('messages') then raise exception 'action non autorisée'; end if;
  if coalesce(trim(subject),'') = '' or coalesce(trim(body),'') = '' then raise exception 'Écris un sujet et un message.'; end if;
  if coalesce(array_length(recipients,1),0) = 0 or array_length(recipients,1) > 300 then raise exception 'Choisis entre 1 et 300 destinataires.'; end if;
  foreach r in array recipients loop
    if exists (select 1 from public.profiles where id = r and status = 'approved') then
      insert into public.support_tickets (member_id, subject, assigned_to, started_by_admin, last_admin_msg_at)
        values (r, left(trim(subject),160), auth.uid(), true, now()) returning id into tid;
      insert into public.support_messages (ticket_id, sender_id, from_member, body) values (tid, auth.uid(), false, left(trim(body),5000));
      ids := ids || tid;
    end if;
  end loop;
  return ids;
end $$;

-- Côté membre : jamais d'identité d'administrateur.
create or replace function public.get_my_tickets() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return query select jsonb_build_object('id', t.id, 'subject', t.subject, 'status', t.status, 'created_at', t.created_at,
      'last_message_at', t.last_message_at, 'from_team', t.started_by_admin,
      'unread', coalesce(t.last_admin_msg_at > coalesce(t.member_read_at, '-infinity'::timestamptz), false))
    from public.support_tickets t where t.member_id = auth.uid() order by t.last_message_at desc;
end $$;
create or replace function public.get_ticket_messages(tid uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.support_tickets where id = tid and member_id = auth.uid()) then return; end if;
  return query select jsonb_build_object('id', m.id, 'mine', m.from_member, 'body', m.body, 'attachments', m.attachments, 'created_at', m.created_at)
    from public.support_messages m where m.ticket_id = tid order by m.created_at;
end $$;
create or replace function public.mark_ticket_read(tid uuid) returns void
language sql security definer set search_path = public as $$
  update public.support_tickets set member_read_at = now() where id = tid and member_id = auth.uid()
$$;

-- Côté équipe.
create or replace function public.get_staff_tickets() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return query select jsonb_build_object('id', t.id, 'subject', t.subject, 'status', t.status, 'created_at', t.created_at,
      'last_message_at', t.last_message_at, 'started_by_admin', t.started_by_admin, 'assigned_to', t.assigned_to,
      'mine', t.assigned_to = auth.uid(),
      'member', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = t.member_id),
      'handler', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = t.assigned_to),
      'last_from_member', (select m.from_member from public.support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1))
    from public.support_tickets t where public.can_staff_ticket(t.id) order by t.last_message_at desc limit 300;
end $$;
create or replace function public.get_staff_messages(tid uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_staff_ticket(tid) then return; end if;
  return query select jsonb_build_object('id', m.id, 'from_member', m.from_member, 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'sender', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = m.sender_id))
    from public.support_messages m where m.ticket_id = tid order by m.created_at;
end $$;

-- Qui a le droit « assistance » : le fondateur, ou un admin ayant « assistance_manage ».
create or replace function public.set_assistance_access(uid uuid, allow boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super() or public.has_perm('assistance_manage')) then raise exception 'action non autorisée'; end if;
  if not exists (select 1 from public.profiles where id = uid and role = 'admin' and status = 'approved' and not is_super) then raise exception 'Cible invalide.'; end if;
  perform set_config('app.perm_ok', '1', true);
  update public.profiles set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('assistance', allow) where id = uid;
end $$;

-- Liste des admins avec leur accès à l'assistance (fondateur ou droit « assistance_manage »).
create or replace function public.get_assistance_admins() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super() or public.has_perm('assistance_manage')) then return; end if;
  return query select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'is_super', p.is_super,
      'assistance', p.is_super or coalesce((p.permissions->>'assistance')::boolean, false))
    from public.profiles p where p.role = 'admin' and p.status = 'approved' order by p.is_super desc, lower(p.nom);
end $$;

-- Si un admin perd l'accès, ses échanges en cours redeviennent disponibles pour les autres.
create or replace function public.release_tickets_on_revoke() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not new.is_super and (new.role <> 'admin' or new.status <> 'approved'
      or (not coalesce((new.permissions->>'assistance')::boolean, false) and not coalesce((new.permissions->>'messages')::boolean, false))) then
    update public.support_tickets set assigned_to = null where assigned_to = new.id and status = 'open';
  end if;
  return new;
end $$;
drop trigger if exists release_tickets_trg on public.profiles;
create trigger release_tickets_trg after update on public.profiles for each row execute function public.release_tickets_on_revoke();

-- ---------- 11. Réseau de frères et sœurs + messages privés ----------------
-- AUCUN accès administrateur à ces tables : seules les deux personnes concernées.
create table if not exists public.network_pairs (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  inviter uuid not null,
  status text not null default 'pending' check (status in ('pending','accepted')),
  a_in boolean not null default false, b_in boolean not null default false,
  a_hidden boolean not null default false, b_hidden boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_a, user_b), check (user_a < user_b)
);
create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 5000),
  attachments jsonb not null default '[]'::jsonb,
  phase text not null check (phase in ('pre','net','cut')),
  delivered boolean not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists dm_pair_idx on public.dm_messages (sender_id, recipient_id, created_at);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, body text not null, other_id uuid,
  created_at timestamptz not null default now(), read_at timestamptz
);
alter table public.network_pairs enable row level security;   -- aucune politique
alter table public.dm_messages enable row level security;     -- aucune politique
alter table public.notifications enable row level security;
drop policy if exists notif_select on public.notifications;
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());

create or replace function public.net_invite(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lo uuid := least(auth.uid(), target); hi uuid := greatest(auth.uid(), target);
        im_lo boolean := (auth.uid() < target); r public.network_pairs;
begin
  if not public.is_approved() or target = me or not exists (select 1 from public.profiles where id = target and status = 'approved') then raise exception 'action non autorisée'; end if;
  select * into r from public.network_pairs where user_a = lo and user_b = hi;
  if not found then
    insert into public.network_pairs (user_a, user_b, inviter, status, a_in, b_in) values (lo, hi, me, 'pending', im_lo, not im_lo);
    return 'sent';
  end if;
  if r.status = 'accepted' then
    update public.network_pairs set a_in = a_in or im_lo, b_in = b_in or not im_lo, updated_at = now() where user_a = lo and user_b = hi returning * into r;
    if r.a_in and r.b_in then return 'connected'; end if;
    update public.network_pairs set status = 'pending', inviter = me, a_hidden = false, b_hidden = false where user_a = lo and user_b = hi;
    return 'sent';
  end if;
  if r.inviter = me then
    update public.network_pairs set a_in = a_in or im_lo, b_in = b_in or not im_lo where user_a = lo and user_b = hi;
    return 'sent';
  end if;
  update public.network_pairs set status = 'accepted', a_in = a_in or im_lo, b_in = b_in or not im_lo, updated_at = now() where user_a = lo and user_b = hi;
  insert into public.notifications (user_id, kind, body, other_id)
    select target, 'network', trim(p.prenoms || ' ' || p.nom) || ' fait désormais partie de ton réseau. Vous pouvez échanger directement ici.', me from public.profiles p where p.id = me;
  return 'connected';
end $$;

create or replace function public.net_respond(from_user uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lo uuid := least(auth.uid(), from_user); hi uuid := greatest(auth.uid(), from_user);
        im_lo boolean := (auth.uid() < from_user); r public.network_pairs;
begin
  select * into r from public.network_pairs where user_a = lo and user_b = hi and status = 'pending' and inviter = from_user;
  if not found then return; end if;
  if accept then
    update public.network_pairs set status = 'accepted', a_in = a_in or im_lo, b_in = b_in or not im_lo, updated_at = now() where user_a = lo and user_b = hi;
    insert into public.notifications (user_id, kind, body, other_id)
      select from_user, 'network', trim(p.prenoms || ' ' || p.nom) || ' fait désormais partie de ton réseau. Vous pouvez échanger directement ici.', me from public.profiles p where p.id = me;
  else
    -- refus silencieux : la personne qui a invité n'est pas prévenue
    update public.network_pairs set a_hidden = a_hidden or im_lo, b_hidden = b_hidden or not im_lo where user_a = lo and user_b = hi;
  end if;
end $$;

create or replace function public.net_remove(other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.network_pairs set a_in = a_in and not (auth.uid() < other), b_in = b_in and not (auth.uid() > other), updated_at = now()
   where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other) and status = 'accepted';
end $$;

-- État du lien vu par la personne qui regarde. Elle ne sait JAMAIS si l'autre l'a retirée.
create or replace function public.net_state(other uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare r public.network_pairs; im_lo boolean := (auth.uid() < other); me_in boolean; me_hidden boolean;
begin
  select * into r from public.network_pairs where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other);
  if not found then return 'none'; end if;
  me_in := case when im_lo then r.a_in else r.b_in end;
  me_hidden := case when im_lo then r.a_hidden else r.b_hidden end;
  if r.status = 'accepted' then return case when me_in then 'network' else 'removed' end; end if;
  if r.inviter = auth.uid() then return 'sent'; end if;
  return case when me_hidden then 'none' else 'incoming' end;
end $$;

create or replace function public.get_network() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  with others as (
    select case when user_a = auth.uid() then user_b else user_a end as oid from public.network_pairs where user_a = auth.uid() or user_b = auth.uid()
    union select case when sender_id = auth.uid() then recipient_id else sender_id end from public.dm_messages
      where sender_id = auth.uid() or (recipient_id = auth.uid() and delivered)
  )
  select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms,
      'photo_path', case when public.can_see(p.visibility, 'photo', p.id) then p.photo_path end,
      'state', public.net_state(p.id),
      'unread', (select count(*) from public.dm_messages m where m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered and m.read_at is null),
      'last_at', (select max(m.created_at) from public.dm_messages m where (m.sender_id = auth.uid() and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered)))
  from others o join public.profiles p on p.id = o.oid where p.status = 'approved';
end $$;

create or replace function public.get_dm_meta(other uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare st text := public.net_state(other); sent integer;
begin
  select count(*) into sent from public.dm_messages where sender_id = auth.uid() and recipient_id = other and phase = 'pre';
  return jsonb_build_object('state', st, 'remaining', greatest(0, 10 - sent));
end $$;

create or replace function public.send_dm(recipient uuid, body text, attachments jsonb default '[]') returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.network_pairs; ph text; sent integer; mid uuid; pk text;
begin
  if not public.is_approved() or recipient = me or not exists (select 1 from public.profiles where id = recipient and status = 'approved') then raise exception 'action non autorisée'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  pk := least(me, recipient)::text || '_' || greatest(me, recipient)::text;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'dm/' || pk || '/') then raise exception 'Pièce jointe invalide.'; end if;
  select * into r from public.network_pairs where user_a = least(me, recipient) and user_b = greatest(me, recipient);
  if not found or r.status = 'pending' then
    ph := 'pre';
    select count(*) into sent from public.dm_messages where sender_id = me and recipient_id = recipient and phase = 'pre';
    if sent >= 10 then raise exception 'Tu as atteint la limite de 10 messages. Ajoute cette personne à ton réseau pour continuer.'; end if;
  elsif public.net_state(recipient) = 'removed' then
    raise exception 'Tu as retiré cette personne de ton réseau. Ajoute-la de nouveau pour reprendre les échanges.';
  elsif r.a_in and r.b_in then ph := 'net';
  else ph := 'cut';
  end if;
  insert into public.dm_messages (sender_id, recipient_id, body, attachments, phase, delivered)
    values (me, recipient, left(coalesce(trim(body),''),5000), coalesce(attachments,'[]'), ph, ph <> 'cut') returning id into mid;
  return mid;
end $$;

create or replace function public.get_conversation(other uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return query select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'attachments', m.attachments, 'created_at', m.created_at)
    from public.dm_messages m
   where (m.sender_id = auth.uid() and m.recipient_id = other) or (m.sender_id = other and m.recipient_id = auth.uid() and m.delivered)
   order by m.created_at limit 500;
end $$;
create or replace function public.mark_dm_read(other uuid) returns void
language sql security definer set search_path = public as $$
  update public.dm_messages set read_at = now() where sender_id = other and recipient_id = auth.uid() and delivered and read_at is null
$$;
create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null
$$;

create or replace function public.get_counters() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_approved() then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'notifs', (select count(*) from public.notifications where user_id = me and read_at is null),
    'dm_unread', (select count(*) from public.dm_messages where recipient_id = me and delivered and read_at is null),
    'invites', (select count(*) from public.network_pairs p where (p.user_a = me or p.user_b = me) and p.status = 'pending' and p.inviter <> me
                 and not case when p.user_a = me then p.a_hidden else p.b_hidden end),
    'support_unread', (select count(*) from public.support_tickets t where t.member_id = me and coalesce(t.last_admin_msg_at > coalesce(t.member_read_at, '-infinity'::timestamptz), false)),
    'staff_waiting', (select count(*) from public.support_tickets t where t.status = 'open' and public.can_staff_ticket(t.id)
                       and (select m.from_member from public.support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1)));
end $$;

-- ---------- 12. Stockage des fichiers ------------------------------------
insert into storage.buckets (id, name, public, file_size_limit) values
  ('library', 'library', false, 52428800), ('site', 'site', false, 10485760), ('chat', 'chat', false, 26214400)
  on conflict (id) do update set file_size_limit = excluded.file_size_limit;

drop policy if exists library_read on storage.objects;
create policy library_read on storage.objects for select to authenticated using (bucket_id = 'library' and public.is_approved());
drop policy if exists library_write on storage.objects;
create policy library_write on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.has_perm('documents'));
drop policy if exists library_delete on storage.objects;
create policy library_delete on storage.objects for delete to authenticated using (bucket_id = 'library' and public.has_perm('documents'));

drop policy if exists site_read on storage.objects;
create policy site_read on storage.objects for select to authenticated using (bucket_id = 'site' and public.is_approved());
drop policy if exists site_write on storage.objects;
create policy site_write on storage.objects for insert to authenticated with check (bucket_id = 'site' and public.has_perm('donations'));
drop policy if exists site_delete on storage.objects;
create policy site_delete on storage.objects for delete to authenticated using (bucket_id = 'site' and public.has_perm('donations'));

-- pièces jointes des échanges : chat/support/<id du ticket>/… et chat/dm/<idA>_<idB>/…
create or replace function public.can_use_chat_path(path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2);
  end if;
  return false;
end $$;
drop policy if exists chat_read on storage.objects;
create policy chat_read on storage.objects for select to authenticated using (bucket_id = 'chat' and public.can_use_chat_path(name));
drop policy if exists chat_insert on storage.objects;
create policy chat_insert on storage.objects for insert to authenticated with check (bucket_id = 'chat' and public.can_use_chat_path(name));

-- ---------- 12b. Modifier / supprimer, notes vocales, épingles, groupes ------
alter table public.library_items add column if not exists folder text check (folder is null or char_length(folder) <= 80);
alter table public.library_items add column if not exists updated_at timestamptz;
alter table public.profiles add column if not exists privacy_accepted_at timestamptz;
alter table public.commissions add column if not exists leader_id uuid references public.profiles(id) on delete set null;
alter table public.commissions add column if not exists announce_only boolean not null default false;
alter table public.dm_messages add column if not exists edited_at timestamptz;
alter table public.dm_messages add column if not exists deleted_all boolean not null default false;
alter table public.dm_messages add column if not exists hidden_for uuid[] not null default '{}';
alter table public.support_messages add column if not exists edited_at timestamptz;
alter table public.support_messages add column if not exists deleted_all boolean not null default false;
alter table public.support_messages add column if not exists hidden_for uuid[] not null default '{}';

create table if not exists public.commission_messages (
  id uuid primary key default gen_random_uuid(),
  commission_id text not null references public.commissions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 5000),
  attachments jsonb not null default '[]'::jsonb,
  pinned boolean not null default false,
  edited_at timestamptz, deleted_all boolean not null default false,
  hidden_for uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists cmsg_idx on public.commission_messages (commission_id, created_at);
alter table public.commission_messages enable row level security;   -- aucune politique : tout passe par les fonctions

-- Épingles et favoris personnels (visibles par leur seul propriétaire).
create table if not exists public.user_marks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('dm','support','group','announcement','library','meeting','prayer')),
  ref_id uuid not null,
  pinned boolean not null default false, starred boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, ref_id)
);
alter table public.user_marks enable row level security;
drop policy if exists marks_own on public.user_marks;
create policy marks_own on public.user_marks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_approved());

create or replace function public.set_mark(kind text, ref uuid, pin boolean default null, star boolean default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.user_marks;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  insert into public.user_marks (user_id, kind, ref_id) values (auth.uid(), kind, ref) on conflict do nothing;
  update public.user_marks set pinned = coalesce(pin, pinned), starred = coalesce(star, starred), updated_at = now()
   where user_id = auth.uid() and user_marks.kind = set_mark.kind and ref_id = ref returning * into r;
  if not r.pinned and not r.starred then delete from public.user_marks where user_id = auth.uid() and user_marks.kind = set_mark.kind and ref_id = ref; end if;
end $$;

create or replace function public.accept_privacy() returns void
language sql security definer set search_path = public as $$
  update public.profiles set privacy_accepted_at = coalesce(privacy_accepted_at, now()) where id = auth.uid()
$$;

-- Responsables de commission.
create or replace function public.can_manage_commission(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_super() or public.has_perm('commissions')
      or exists (select 1 from public.commissions c where c.id = cid and c.leader_id = auth.uid())
$$;
create or replace function public.can_read_commission(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_approved() and (public.can_manage_commission(cid)
      or exists (select 1 from public.commission_members m where m.commission_id = cid and m.user_id = auth.uid() and m.status = 'approved'))
$$;

create or replace function public.get_commission_members(cid text) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_read_commission(cid) then return; end if;
  return query
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'prenoms', p.prenoms,
    'leader', exists (select 1 from public.commissions c where c.id = cid and c.leader_id = p.id),
    'photo_path', case when public.can_see(p.visibility,'photo',p.id) then p.photo_path end))
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.commission_id = cid and m.status = 'approved' and p.status = 'approved'
  order by lower(p.nom), lower(p.prenoms);
end $$;

create or replace function public.get_commission_requests() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select jsonb_build_object('commission_id', m.commission_id, 'user_id', m.user_id, 'created_at', m.created_at, 'nom', p.nom, 'prenoms', p.prenoms)
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.status = 'pending' and public.can_manage_commission(m.commission_id) order by m.created_at;
end $$;

create or replace function public.get_commission_meta() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query select jsonb_build_object('id', c.id, 'announce_only', c.announce_only, 'leader_id', c.leader_id,
    'leader', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = c.leader_id),
    'can_manage', public.can_manage_commission(c.id), 'can_read', public.can_read_commission(c.id)) from public.commissions c;
end $$;

create or replace function public.decide_commission_request(cid text, uid uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  if approve then update public.commission_members set status = 'approved' where commission_id = cid and user_id = uid and status = 'pending';
  else delete from public.commission_members where commission_id = cid and user_id = uid and status = 'pending'; end if;
end $$;
create or replace function public.remove_commission_member(cid text, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  delete from public.commission_members where commission_id = cid and user_id = uid;
  update public.commissions set leader_id = null where id = cid and leader_id = uid;
end $$;
create or replace function public.set_commission_leader(cid text, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super() or public.has_perm('commissions')) then raise exception 'action non autorisée'; end if;
  if uid is not null then
    if not exists (select 1 from public.profiles where id = uid and status = 'approved') then raise exception 'Membre invalide.'; end if;
    insert into public.commission_members (commission_id, user_id, status) values (cid, uid, 'approved')
      on conflict (commission_id, user_id) do update set status = 'approved';
  end if;
  update public.commissions set leader_id = uid where id = cid;
end $$;
create or replace function public.set_commission_announce_only(cid text, v boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  update public.commissions set announce_only = v where id = cid;
end $$;

-- Messages de groupe.
create or replace function public.get_group_messages(cid text) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_read_commission(cid) then return; end if;
  return query
  select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', case when m.deleted_all then '' else m.body end,
      'attachments', case when m.deleted_all then '[]'::jsonb else m.attachments end, 'created_at', m.created_at, 'edited_at', m.edited_at,
      'deleted', m.deleted_all, 'group_pinned', m.pinned,
      'sender', jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'role', p.role, 'is_super', p.is_super,
                 'photo_path', case when public.can_see(p.visibility,'photo',p.id) then p.photo_path end),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'group' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'group' and um.ref_id = m.id), false))
  from (select * from public.commission_messages where commission_id = cid and not (auth.uid() = any (hidden_for)) order by created_at desc limit 300) m
  join public.profiles p on p.id = m.sender_id order by m.created_at;
end $$;

create or replace function public.send_group_message(cid text, body text, attachments jsonb default '[]') returns uuid
language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if not public.can_read_commission(cid) then raise exception 'action non autorisée'; end if;
  if (select announce_only from public.commissions where id = cid) and not public.can_manage_commission(cid) then
    raise exception 'Ce groupe est en mode annonces : seuls les responsables peuvent écrire pour le moment.'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'group/' || cid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.commission_messages (commission_id, sender_id, body, attachments) values (cid, auth.uid(), left(coalesce(trim(body),''),5000), coalesce(attachments,'[]')) returning id into mid;
  return mid;
end $$;

create or replace function public.pin_group_message(mid uuid, pin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cid text;
begin
  select commission_id into cid from public.commission_messages where id = mid;
  if cid is null or not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  update public.commission_messages set pinned = pin where id = mid;
end $$;

-- Modifier / supprimer (comme sur WhatsApp : pour soi seul, ou pour tous).
create or replace function public.edit_message(kind text, mid uuid, new_body text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer := 0; b text := left(coalesce(trim(new_body),''),5000);
begin
  if b = '' then raise exception 'Le message ne peut pas être vide.'; end if;
  if kind = 'dm' then update public.dm_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all;
  elsif kind = 'support' then update public.support_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all and public.can_access_ticket(ticket_id);
  elsif kind = 'group' then update public.commission_messages set body = b, edited_at = now() where id = mid and sender_id = auth.uid() and not deleted_all and public.can_read_commission(commission_id);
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
  else raise exception 'Type inconnu.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Tu ne peux pas supprimer ce message.'; end if;
end $$;

-- Lecture des conversations : mêmes règles que plus haut, avec modifications, suppressions et marques.
create or replace function public.get_conversation(other uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return query select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_all,
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false))
    from public.dm_messages m
   where ((m.sender_id = auth.uid() and m.recipient_id = other) or (m.sender_id = other and m.recipient_id = auth.uid() and m.delivered))
     and not (auth.uid() = any (m.hidden_for))
   order by m.created_at limit 500;
end $$;
create or replace function public.get_ticket_messages(tid uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.support_tickets where id = tid and member_id = auth.uid()) then return; end if;
  return query select jsonb_build_object('id', m.id, 'mine', m.from_member, 'body', m.body, 'attachments', m.attachments, 'created_at', m.created_at,
      'edited_at', m.edited_at, 'deleted', m.deleted_all, 'own', m.sender_id = auth.uid(),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false))
    from public.support_messages m where m.ticket_id = tid and not (auth.uid() = any (m.hidden_for)) order by m.created_at;
end $$;
create or replace function public.get_staff_messages(tid uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_staff_ticket(tid) then return; end if;
  return query select jsonb_build_object('id', m.id, 'from_member', m.from_member, 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_all, 'own', m.sender_id = auth.uid(),
      'sender', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = m.sender_id),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false))
    from public.support_messages m where m.ticket_id = tid and not (auth.uid() = any (m.hidden_for)) order by m.created_at;
end $$;

-- Mes messages épinglés / favoris (uniquement ceux auxquels j'ai encore accès).
create or replace function public.get_marked_messages() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  select jsonb_build_object('kind','dm','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'other_id', case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end,
      'label', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end))
    from public.user_marks u join public.dm_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'dm' and not m.deleted_all and not (auth.uid() = any (m.hidden_for))
     and (m.sender_id = auth.uid() or (m.recipient_id = auth.uid() and m.delivered))
  union all
  select jsonb_build_object('kind','group','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'cid', m.commission_id, 'label', (select c.name from public.commissions c where c.id = m.commission_id))
    from public.user_marks u join public.commission_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'group' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_read_commission(m.commission_id)
  union all
  select jsonb_build_object('kind','support','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'tid', m.ticket_id, 'label', (select t.subject from public.support_tickets t where t.id = m.ticket_id),
      'member_side', exists (select 1 from public.support_tickets t where t.id = m.ticket_id and t.member_id = auth.uid()))
    from public.user_marks u join public.support_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'support' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_access_ticket(m.ticket_id);
end $$;

-- Stockage des pièces jointes de groupe.
create or replace function public.can_use_chat_path(path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'group' and parts[2] ~ '^[a-z0-9_-]{1,40}$' then return public.can_read_commission(parts[2]); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2);
  end if;
  return false;
end $$;

-- ---------- 13. Droits d'appel : réservés aux utilisateurs connectés -------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- =====================================================================
--  FIN. Pour te nommer premier administrateur, après ton inscription
--  dans l'application, exécute (avec TON e-mail) :
--
--    update public.profiles set role = 'admin', status = 'approved', is_super = true
--    where email = 'ton.email@exemple.com';
--
--  Les autres admins se nomment ensuite dans l'application (Administration >
--  Administrateurs), où tu choisis un par un ce qu'ils ont le droit de faire.
-- =====================================================================
