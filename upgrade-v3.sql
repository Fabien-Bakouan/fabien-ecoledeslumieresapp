-- Mise à jour v3 (étape 1) : annonces avec fichiers, verset de la semaine, méditation du jour,
-- notifications du Fondateur et des admins, signalements. N'efface rien.

-- Un administrateur approuvé (quels que soient ses droits)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved')
$$;

-- Stockage des contenus publiés par l'administration (annonces, notifications, méditations, enseignements…)
insert into storage.buckets (id, name, public, file_size_limit) values ('content', 'content', false, 52428800)
  on conflict (id) do update set file_size_limit = excluded.file_size_limit;
drop policy if exists content_read on storage.objects;
create policy content_read on storage.objects for select to authenticated using (bucket_id = 'content' and public.is_approved());
drop policy if exists content_write on storage.objects;
create policy content_write on storage.objects for insert to authenticated with check (bucket_id = 'content' and public.is_admin());
drop policy if exists content_delete on storage.objects;
create policy content_delete on storage.objects for delete to authenticated using (bucket_id = 'content' and public.is_admin());

-- 1) Annonces : fichiers joints + téléchargement autorisé ou non
alter table public.announcements add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.announcements add column if not exists allow_download boolean not null default true;

-- 2) Verset de la semaine et méditation du jour (une seule ligne chacun, reste affichée tant qu'on ne la change pas)
create table if not exists public.daily_items (
  kind text primary key check (kind in ('verse_week', 'meditation_day')),
  title text not null default '' check (char_length(title) <= 200),
  reference text not null default '' check (char_length(reference) <= 120),
  body text not null default '' check (char_length(body) <= 60000),
  attachments jsonb not null default '[]'::jsonb,
  allow_download boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.daily_items enable row level security;
drop policy if exists daily_read on public.daily_items;
create policy daily_read on public.daily_items for select to authenticated using (public.is_approved());
drop policy if exists daily_write on public.daily_items;
create policy daily_write on public.daily_items for all to authenticated using (public.has_perm('daily')) with check (public.has_perm('daily'));

-- 3) Notifications envoyées par le Fondateur ou les admins autorisés (pas de réponse possible)
create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 60000),
  verse_ref text not null default '' check (char_length(verse_ref) <= 120),
  verse_text text not null default '' check (char_length(verse_text) <= 4000),
  link text check (link is null or link ~ '^https://'),
  attachments jsonb not null default '[]'::jsonb,
  allow_download boolean not null default true,
  recipients uuid[],               -- null = tous les membres
  created_at timestamptz not null default now()
);
create table if not exists public.broadcast_reads (
  broadcast_id uuid not null references public.broadcasts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (broadcast_id, user_id)
);
alter table public.broadcasts enable row level security;
alter table public.broadcast_reads enable row level security;
drop policy if exists bc_read on public.broadcasts;
create policy bc_read on public.broadcasts for select to authenticated
  using (public.is_approved() and (recipients is null or auth.uid() = any (recipients) or public.has_perm('broadcast')));
drop policy if exists bc_write on public.broadcasts;
create policy bc_write on public.broadcasts for insert to authenticated with check (public.has_perm('broadcast') and sender_id = auth.uid());
drop policy if exists bc_delete on public.broadcasts;
create policy bc_delete on public.broadcasts for delete to authenticated using (public.has_perm('broadcast'));
drop policy if exists bcr_own on public.broadcast_reads;
create policy bcr_own on public.broadcast_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 4) Signalements de contenus contraires aux bonnes valeurs
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,   -- null = repéré automatiquement
  kind text not null check (kind in ('dm', 'group', 'support', 'other')),
  ref_id uuid,
  author_id uuid references public.profiles(id) on delete set null,
  place text not null default '',
  excerpt text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  reason text not null default '' check (char_length(reason) <= 500),
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists rep_read on public.reports;
create policy rep_read on public.reports for select to authenticated using (public.has_perm('moderation'));
drop policy if exists rep_update on public.reports;
create policy rep_update on public.reports for update to authenticated using (public.has_perm('moderation')) with check (public.has_perm('moderation'));

create or replace function public.notify_moderators(msg text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, body)
  select id, 'moderation', msg from public.profiles
   where role = 'admin' and status = 'approved' and (is_super or coalesce((permissions->>'moderation')::boolean, false));
$$;

revoke execute on function public.notify_moderators(text) from public, anon, authenticated;

create or replace function public.report_content(kind text, ref uuid, reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare b text; a jsonb; au uuid; pl text;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if kind = 'dm' then
    select m.body, m.attachments, m.sender_id, 'Discussion privée' into b, a, au, pl from public.dm_messages m
     where m.id = ref and m.recipient_id = auth.uid() and m.delivered;   -- seul le destinataire peut signaler
  elsif kind = 'group' then
    select m.body, m.attachments, m.sender_id, 'Commission : ' || c.name into b, a, au, pl from public.commission_messages m join public.commissions c on c.id = m.commission_id
     where m.id = ref and public.can_read_commission(m.commission_id);
  elsif kind = 'support' then
    select m.body, m.attachments, m.sender_id, 'Assistance' into b, a, au, pl from public.support_messages m where m.id = ref and public.can_access_ticket(m.ticket_id);
  end if;
  if au is null then raise exception 'Message introuvable.'; end if;
  insert into public.reports (reporter_id, kind, ref_id, author_id, place, excerpt, attachments, reason)
    values (auth.uid(), kind, ref, au, pl, left(coalesce(b, ''), 2000), coalesce(a, '[]'), left(coalesce(reason, ''), 500));
  perform public.notify_moderators('Un contenu a été signalé (' || pl || '). Ouvre Administration › Signalements.');
end $$;

-- Repérage automatique de mots grossiers dans les commissions (les discussions privées ne sont jamais lues)
create or replace function public.auto_flag_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.body ~* '\m(pute|putain|salope|connard|connasse|encul[ée]|niquer?|nique ta|ntm|fdp|porno\w*|bite|chatte|b[aâ]tard|p[ée]d[ée]|baise[rz]?|branle\w*|sexe)\M' then
    insert into public.reports (reporter_id, kind, ref_id, author_id, place, excerpt, attachments, reason)
      select null, 'group', new.id, new.sender_id, 'Commission : ' || c.name, left(new.body, 2000), new.attachments, 'Repéré automatiquement (mot inapproprié)'
        from public.commissions c where c.id = new.commission_id;
    perform public.notify_moderators('Un message avec des mots inappropriés a été repéré dans une commission. Ouvre Administration › Signalements.');
  end if;
  return new;
end $$;
drop trigger if exists auto_flag_group on public.commission_messages;
create trigger auto_flag_group after insert on public.commission_messages for each row execute function public.auto_flag_group();

-- Les modérateurs peuvent voir les fichiers d'un message signalé
create or replace function public.can_use_chat_path(path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if public.has_perm('moderation') and exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = path) then return true; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'group' and parts[2] ~ '^[a-z0-9_-]{1,40}$' then return public.can_read_commission(parts[2]); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2);
  end if;
  return false;
end $$;

-- Compteurs : notifications de l'administration non lues + signalements ouverts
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
    'reports', case when public.has_perm('moderation') then (select count(*) from public.reports where status = 'open') else 0 end);
end $$;
