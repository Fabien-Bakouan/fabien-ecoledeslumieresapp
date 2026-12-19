-- Étape 7 : notifications sur le téléphone (Web Push) et rappels de réunion.
-- Les clés (VAPID, secret partagé) sont rangées dans private.push_config, remplie à part (jamais dans ce dépôt public).

create extension if not exists pg_net;
create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.push_config (
  id int primary key default 1 check (id = 1),
  fn_url text not null,
  secret text not null,
  vapid_public text not null,
  vapid_private text not null,
  subject text not null
);
create table if not exists private.push_reminders (key text primary key, sent_at timestamptz not null default now());

-- Abonnements (un par appareil) et préférences de chaque membre.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;   -- aucune politique : tout passe par les fonctions

create table if not exists public.push_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  dm boolean not null default true,        -- messages privés, invitations, assistance
  groups boolean not null default true,    -- commissions et groupes
  news boolean not null default true,      -- annonces, notifications de l'École, verset, méditation, enseignements
  meetings boolean not null default true   -- réunions programmées et rappels
);
alter table public.push_prefs enable row level security;

-- Lecture de la configuration par la fonction d'envoi (clé de service uniquement).
create or replace function public.push_config() returns json
language sql stable security definer set search_path = public, private as $$
  select json_build_object('secret', secret, 'vapid_public', vapid_public, 'vapid_private', vapid_private, 'subject', subject) from private.push_config where id = 1;
$$;
revoke all on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;

-- ------------------------------------------------------------------ fonctions des membres
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Action non autorisée.'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Abonnement invalide'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, ua)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, updated_at = now();
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.get_push_prefs() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'dm', coalesce(p.dm, true), 'groups', coalesce(p.groups, true), 'news', coalesce(p.news, true), 'meetings', coalesce(p.meetings, true),
    'devices', (select count(*) from public.push_subscriptions s where s.user_id = auth.uid()))
  from (select 1) x left join public.push_prefs p on p.user_id = auth.uid();
$$;

create or replace function public.set_push_prefs(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Action non autorisée.'; end if;
  insert into public.push_prefs (user_id, dm, groups, news, meetings)
    values (auth.uid(), coalesce((p->>'dm')::boolean, true), coalesce((p->>'groups')::boolean, true), coalesce((p->>'news')::boolean, true), coalesce((p->>'meetings')::boolean, true))
    on conflict (user_id) do update set dm = excluded.dm, groups = excluded.groups, news = excluded.news, meetings = excluded.meetings;
end $$;

-- ------------------------------------------------------------------ envoi
create or replace function private.pname(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(split_part(coalesce(prenoms, ''), ' ', 1) || ' ' || coalesce(nom, '')), ''), 'Un membre') from public.profiles where id = uid;
$$;

create or replace function private.approved_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.profiles where status = 'approved';
$$;

-- Envoie une notification aux membres donnés, selon leurs préférences. Ne bloque jamais l'action d'origine.
create or replace function private.push_send(uids uuid[], cat text, p_title text, p_body text, p_url text, p_tag text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare cfg private.push_config; targets uuid[];
begin
  select * into cfg from private.push_config where id = 1;
  if cfg is null or uids is null then return; end if;
  select array_agg(distinct s.user_id) into targets
    from public.push_subscriptions s left join public.push_prefs p on p.user_id = s.user_id
    where s.user_id = any(uids)
      and case cat when 'dm' then coalesce(p.dm, true) when 'groups' then coalesce(p.groups, true)
                   when 'news' then coalesce(p.news, true) when 'meetings' then coalesce(p.meetings, true) else true end;
  if targets is null then return; end if;
  perform net.http_post(
    url := cfg.fn_url,
    body := jsonb_build_object('user_ids', to_jsonb(targets), 'title', left(p_title, 120), 'body', left(coalesce(p_body, ''), 240), 'url', coalesce(p_url, '#/accueil'), 'tag', p_tag),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
    timeout_milliseconds := 8000);
exception when others then
  raise warning 'push_send: %', sqlerrm;
end $$;

create or replace function public.send_test_push() returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'Action non autorisée.'; end if;
  perform private.push_send(array[auth.uid()], 'test', 'École des Lumières', 'Les notifications fonctionnent sur cet appareil 🙏', '#/accueil', 'test');
end $$;

grant execute on function public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text),
  public.get_push_prefs(), public.set_push_prefs(jsonb), public.send_test_push() to authenticated;

-- ------------------------------------------------------------------ déclencheurs
create or replace function private.trg_push() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare r uuid[]; t text; plain text;
begin
  if TG_TABLE_NAME = 'dm_messages' then
    if new.delivered then
      perform private.push_send(array[new.recipient_id], 'dm', private.pname(new.sender_id), 'T''a envoyé un message', '#/reseau/' || new.sender_id, 'dm-' || new.sender_id);
    end if;
  elsif TG_TABLE_NAME = 'commission_messages' then
    select array_agg(user_id) into r from public.commission_members where commission_id = new.commission_id and status = 'approved' and user_id <> new.sender_id;
    select name into t from public.commissions where id = new.commission_id;
    perform private.push_send(r, 'groups', coalesce(t, 'Commission'), private.pname(new.sender_id) || ' a écrit dans la commission', '#/commissions/' || new.commission_id, 'c-' || new.commission_id);
  elsif TG_TABLE_NAME = 'mgroup_messages' then
    select array_agg(user_id) into r from public.mgroup_members where group_id = new.group_id and status = 'joined' and user_id is distinct from new.sender_id;
    select name into t from public.mgroups where id = new.group_id;
    perform private.push_send(r, 'groups', coalesce(t, 'Groupe'), coalesce(private.pname(new.sender_id), 'Un membre') || ' a écrit dans le groupe', '#/groupes/' || new.group_id, 'g-' || new.group_id);
  elsif TG_TABLE_NAME = 'support_messages' then
    if not new.from_member then
      select array[member_id] into r from public.support_tickets where id = new.ticket_id;
      perform private.push_send(r, 'dm', 'Assistance', 'L''équipe de l''École t''a répondu', '#/assistance/' || new.ticket_id, 'sup-' || new.ticket_id);
    else
      select array[assigned_to] into r from public.support_tickets where id = new.ticket_id and assigned_to is not null;
      perform private.push_send(r, 'dm', 'Assistance', 'Nouveau message d''un membre', '#/admin', 'sup-' || new.ticket_id);
    end if;
  elsif TG_TABLE_NAME = 'notifications' then
    perform private.push_send(array[new.user_id],
      case new.kind when 'mgroup' then 'groups' when 'meditation' then 'news' else 'dm' end,
      'École des Lumières', new.body,
      case new.kind when 'network' then '#/reseau' when 'mgroup' then '#/groupes' when 'meditation' then '#/meditations' else '#/accueil' end, null);
  elsif TG_TABLE_NAME = 'announcements' then
    perform private.push_send(private.approved_ids(), 'news', 'Nouvelle annonce', new.title, '#/annonces', 'ann');
  elsif TG_TABLE_NAME = 'broadcasts' then
    plain := trim(regexp_replace(regexp_replace(coalesce(nullif(new.verse_text, ''), new.body), '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g'));
    perform private.push_send(coalesce(new.recipients, private.approved_ids()), 'news', new.title, coalesce(nullif(plain, ''), 'Nouvelle notification de l''École'), '#/notifications', 'bc-' || new.id);
  elsif TG_TABLE_NAME = 'meetings' then
    perform private.push_send(private.approved_ids(), 'meetings', 'Nouvelle réunion programmée',
      coalesce(nullif(new.title, ''), 'Réunion') || ' · ' || to_char(new.starts_at at time zone 'Africa/Ouagadougou', 'DD/MM à HH24"h"MI') || ' (GMT)', '#/reunions', 'meet-' || new.id);
  elsif TG_TABLE_NAME = 'daily_items' then
    if coalesce(new.body, '') <> '' and (TG_OP = 'INSERT' or new.body is distinct from old.body or new.reference is distinct from old.reference) then
      if new.kind = 'verse_week' then
        perform private.push_send(private.approved_ids(), 'news', 'Verset de la semaine', new.reference, '#/accueil', 'verse');
      elsif new.kind = 'meditation_day' then
        perform private.push_send(private.approved_ids(), 'news', 'Méditation du jour', coalesce(nullif(new.title, ''), 'Une nouvelle méditation est en ligne'), '#/meditation-du-jour', 'med');
      end if;
    end if;
  elsif TG_TABLE_NAME = 'teachings' then
    perform private.push_send(private.approved_ids(), 'news', 'Nouvel enseignement', new.title, '#/enseignements', 'teach');
  elsif TG_TABLE_NAME = 'songs' then
    perform private.push_send(private.approved_ids(), 'news', 'Louange et adoration', new.title, '#/louange', 'song');
  end if;
  return null;
exception when others then
  raise warning 'trg_push %: %', TG_TABLE_NAME, sqlerrm;
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['dm_messages','commission_messages','mgroup_messages','support_messages','notifications','announcements','broadcasts','meetings','teachings','songs'] loop
    execute format('drop trigger if exists push_notify on public.%I', t);
    execute format('create trigger push_notify after insert on public.%I for each row execute function private.trg_push()', t);
  end loop;
  drop trigger if exists push_notify on public.daily_items;
  create trigger push_notify after insert or update on public.daily_items for each row execute function private.trg_push();
end $$;

-- ------------------------------------------------------------------ rappels (toutes les 5 minutes)
create or replace function private.meeting_reminders() returns void
language plpgsql security definer set search_path = public, private as $$
declare m record; ws timestamptz; d date := (now() at time zone 'Africa/Ouagadougou')::date;
begin
  delete from private.push_reminders where sent_at < now() - interval '3 days';
  -- Réunions programmées : 1 heure avant, puis au début.
  for m in select * from public.meetings where starts_at > now() - interval '10 minutes' and starts_at <= now() + interval '60 minutes' loop
    if m.starts_at > now() + interval '45 minutes' then
      insert into private.push_reminders values ('h-' || m.id) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'Rappel : réunion dans 1 heure', coalesce(nullif(m.title, ''), 'Réunion') || ' · ' || to_char(m.starts_at at time zone 'Africa/Ouagadougou', 'HH24"h"MI') || ' (GMT)', '#/reunions', 'meet-' || m.id); end if;
    elsif m.starts_at <= now() + interval '5 minutes' then
      insert into private.push_reminders values ('s-' || m.id) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'La réunion commence', coalesce(nullif(m.title, ''), 'Réunion') || ' : rejoins-nous maintenant 🙏', '#/reunions', 'meet-' || m.id); end if;
    end if;
  end loop;
  -- Réunion hebdomadaire du samedi, 21 h (heure de Ouagadougou).
  if extract(dow from d) = 6 then
    ws := (d + time '21:00') at time zone 'Africa/Ouagadougou';
    if now() between ws - interval '60 minutes' and ws - interval '45 minutes' then
      insert into private.push_reminders values ('wh-' || d) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'Rappel : réunion du samedi dans 1 heure', 'Rendez-vous à 21 h (GMT) sur Google Meet', '#/accueil', 'weekly'); end if;
    elsif now() between ws - interval '5 minutes' and ws + interval '10 minutes' then
      insert into private.push_reminders values ('ws-' || d) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'La réunion du samedi commence', 'Rejoins-nous maintenant sur Google Meet 🙏', '#/accueil', 'weekly'); end if;
    end if;
  end if;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'edl-reminders';
select cron.schedule('edl-reminders', '*/5 * * * *', 'select private.meeting_reminders()');
-- Fil des nouveautés dans « Notifications » (posts, annonces, réunions, enseignements, louange, verset, méditation).
create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  title text not null,
  body text not null default '',
  url text not null default '#/accueil',
  actor uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists activity_created on public.activity (created_at desc);
alter table public.activity enable row level security;
drop policy if exists activity_read on public.activity;
create policy activity_read on public.activity for select to authenticated using (public.is_approved());
grant select on public.activity to authenticated;

create table if not exists public.activity_seen (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.activity_seen enable row level security;

create or replace function public.mark_activity_seen() returns void
language sql security definer set search_path = public as $$
  insert into public.activity_seen (user_id, seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set seen_at = now();
$$;
grant execute on function public.mark_activity_seen() to authenticated;

create or replace function public.activity_seen_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select seen_at from public.activity_seen where user_id = auth.uid()), (select created_at from public.profiles where id = auth.uid()));
$$;
grant execute on function public.activity_seen_at() to authenticated;

create or replace function private.trg_activity() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare k text; t text; b text := ''; u text;
begin
  if TG_TABLE_NAME = 'library_items' then
    k := 'post'; t := 'Nouveau post : ' || new.title; b := coalesce(new.description, ''); u := '#/posts';
    perform private.push_send(private.approved_ids(), 'news', 'Nouveau post', new.title, '#/posts', 'post');
  elsif TG_TABLE_NAME = 'announcements' then
    k := 'announcement'; t := 'Nouvelle annonce : ' || new.title; b := regexp_replace(coalesce(new.body, ''), '<[^>]+>', ' ', 'g'); u := '#/annonces';
  elsif TG_TABLE_NAME = 'meetings' then
    k := 'meeting'; t := 'Réunion programmée : ' || coalesce(nullif(new.title, ''), 'Réunion');
    b := to_char(new.starts_at at time zone 'Africa/Ouagadougou', 'DD/MM/YYYY à HH24"h"MI') || ' (GMT)' || coalesce(' · ' || nullif(new.speaker, ''), ''); u := '#/reunions';
  elsif TG_TABLE_NAME = 'teachings' then
    k := 'teaching'; t := 'Nouvel enseignement : ' || new.title; b := coalesce(new.speaker, ''); u := '#/enseignements';
  elsif TG_TABLE_NAME = 'songs' then
    k := 'song'; t := 'Louange et adoration : ' || new.title; b := coalesce(new.artist, ''); u := '#/louange';
  elsif TG_TABLE_NAME = 'daily_items' then
    if coalesce(new.body, '') = '' or not (TG_OP = 'INSERT' or new.body is distinct from old.body or new.reference is distinct from old.reference) then return null; end if;
    if new.kind = 'verse_week' then k := 'verse'; t := 'Nouveau verset de la semaine'; b := new.reference; u := '#/accueil';
    elsif new.kind = 'meditation_day' then k := 'meditation'; t := 'Méditation du jour : ' || coalesce(nullif(new.title, ''), 'nouvelle méditation'); u := '#/meditation-du-jour';
    else return null; end if;
  else return null; end if;
  insert into public.activity (kind, title, body, url, actor) values (k, left(t, 220), left(trim(regexp_replace(b, '\s+', ' ', 'g')), 300), u, auth.uid());
  delete from public.activity where created_at < now() - interval '120 days';
  return null;
exception when others then
  raise warning 'trg_activity %: %', TG_TABLE_NAME, sqlerrm;
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['library_items','announcements','meetings','teachings','songs'] loop
    execute format('drop trigger if exists activity_feed on public.%I', t);
    execute format('create trigger activity_feed after insert on public.%I for each row execute function private.trg_activity()', t);
  end loop;
  drop trigger if exists activity_feed on public.daily_items;
  create trigger activity_feed after insert or update on public.daily_items for each row execute function private.trg_activity();
end $$;

create or replace function public.get_counters()
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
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
    'activity', (select count(*) from public.activity a where a.created_at > public.activity_seen_at() and a.actor is distinct from me),
    'reports', case when public.has_perm('moderation') then (select count(*) from public.reports where status = 'open') else 0 end,
    'mgroup_invites', (select count(*) from public.mgroup_members where user_id = me and status = 'invited'),
    'mgroup_unread', (select count(*) from public.mgroup_members mm join public.mgroup_messages m on m.group_id = mm.group_id
                       where mm.user_id = me and mm.status = 'joined' and m.created_at > mm.last_read_at and m.sender_id is distinct from me and not m.deleted_all));
end $function$;
grant select, delete on public.push_subscriptions to service_role;
