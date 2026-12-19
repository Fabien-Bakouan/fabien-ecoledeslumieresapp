-- Instantané des fonctions SQL (schémas public et private) de la base Supabase.
-- Généré automatiquement le 2026-12-19. Sert de référence : la base en ligne fait foi.

-- private.admin_ids
CREATE OR REPLACE FUNCTION private.admin_ids(perm text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select array_agg(id) from public.profiles
   where role = 'admin' and status = 'approved' and (is_super or coalesce((permissions->>perm)::boolean, false));
$function$;

-- private.approved_ids
CREATE OR REPLACE FUNCTION private.approved_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(array_agg(id), '{}') from public.profiles where status = 'approved';
$function$;

-- private.dm_status
CREATE OR REPLACE FUNCTION private.dm_status(m dm_messages)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when not m.delivered then 'sent'
    when m.read_at is not null and private.receipts_on(m.sender_id) and private.receipts_on(m.recipient_id) then 'read'
    when m.received_at is not null or m.read_at is not null then 'received'
    else 'sent' end
$function$;

-- private.meeting_reminders
CREATE OR REPLACE FUNCTION private.meeting_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare m record; ws timestamptz; d date := (now() at time zone 'Africa/Ouagadougou')::date;
begin
  delete from private.push_reminders where sent_at < now() - interval '3 days';
  for m in select * from public.meetings where starts_at > now() - interval '10 minutes' and starts_at <= now() + interval '60 minutes' loop
    if m.starts_at > now() + interval '45 minutes' then
      insert into private.push_reminders values ('h-' || m.id) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'Rappel : réunion dans 1 heure', coalesce(nullif(m.title, ''), 'Réunion') || ' · ' || to_char(m.starts_at at time zone 'Africa/Ouagadougou', 'HH24"h"MI') || ' (GMT)', '#/reunions', 'meet-' || m.id); end if;
    elsif m.starts_at <= now() + interval '5 minutes' then
      insert into private.push_reminders values ('s-' || m.id) on conflict do nothing;
      if found then perform private.push_send(private.approved_ids(), 'meetings', 'La réunion commence', coalesce(nullif(m.title, ''), 'Réunion') || ' : rejoins-nous maintenant 🙏', '#/reunions', 'meet-' || m.id); end if;
    end if;
  end loop;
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
end $function$;

-- private.notify_admins
CREATE OR REPLACE FUNCTION private.notify_admins(perm text, k text, msg text, skip uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.notifications (user_id, kind, body)
  select u, k, left(msg, 300) from unnest(private.admin_ids(perm)) u where u is distinct from skip;
$function$;

-- private.pname
CREATE OR REPLACE FUNCTION private.pname(uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(nullif(trim(split_part(coalesce(prenoms, ''), ' ', 1) || ' ' || coalesce(nom, '')), ''), 'Un membre') from public.profiles where id = uid;
$function$;

-- private.push_send
CREATE OR REPLACE FUNCTION private.push_send(uids uuid[], cat text, p_title text, p_body text, p_url text, p_tag text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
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
end $function$;

-- private.receipts_on
CREATE OR REPLACE FUNCTION private.receipts_on(uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select coalesce((select read_receipts from public.profiles where id = uid), true) $function$;

-- private.signup_alert
CREATE OR REPLACE FUNCTION private.signup_alert(uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare p public.profiles; nm text;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null or p.status <> 'pending' then return; end if;
  nm := nullif(trim(coalesce(p.prenoms, '') || ' ' || coalesce(p.nom, '')), '');
  perform private.notify_admins('members_approve', 'admin',
    'Nouvelle inscription : ' || coalesce(nm, coalesce(p.email, 'un nouveau membre')) || ' attend ta validation dans Administration.', p.id);
end $function$;

-- private.storage_snapshot
CREATE OR REPLACE FUNCTION private.storage_snapshot()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage', 'private'
AS $function$
declare dbb bigint := pg_database_size(current_database());
        fb bigint; fc int; mem int; a private.storage_alert;
        db_pct int; f_pct int; step int; msg text;
begin
  select coalesce(sum((metadata->>'size')::bigint), 0), count(*) into fb, fc from storage.objects;
  select count(*) into mem from public.profiles where status = 'approved';
  insert into private.storage_history (day, db_bytes, files_bytes, files_count, members, updated_at)
  values (current_date, dbb, fb, fc, mem, now())
  on conflict (day) do update set db_bytes = excluded.db_bytes, files_bytes = excluded.files_bytes,
    files_count = excluded.files_count, members = excluded.members, updated_at = now();
  delete from private.storage_history where day < current_date - 400;

  select * into a from private.storage_alert where id;
  db_pct := floor(dbb * 100.0 / (500 * 1048576));
  f_pct := floor(fb * 100.0 / (1024 * 1048576));
  -- paliers : seuil, puis tous les 5 %
  if a.enabled then
    if db_pct >= a.threshold then
      step := a.threshold + ((db_pct - a.threshold) / 5) * 5;
      if step > a.db_alerted then
        msg := 'Stockage : la base de données est remplie à ' || db_pct || ' % (' || round(dbb / 1048576.0) || ' Mo sur 500 Mo). Ouvre Administration › Espace utilisé.';
        insert into public.notifications (user_id, kind, body) select id, 'admin', msg from public.profiles where is_super and status = 'approved';
        update private.storage_alert set db_alerted = step where id;
      end if;
    end if;
    if f_pct >= a.threshold then
      step := a.threshold + ((f_pct - a.threshold) / 5) * 5;
      if step > a.files_alerted then
        msg := 'Stockage : les fichiers occupent ' || f_pct || ' % de l''espace (' || round(fb / 1048576.0) || ' Mo sur 1 Go). Ouvre Administration › Espace utilisé.';
        insert into public.notifications (user_id, kind, body) select id, 'admin', msg from public.profiles where is_super and status = 'approved';
        update private.storage_alert set files_alerted = step where id;
      end if;
    end if;
  end if;
  -- l'espace est redescendu : on pourra prévenir de nouveau
  if db_pct < a.threshold then update private.storage_alert set db_alerted = 0 where id and db_alerted <> 0; end if;
  if f_pct < a.threshold then update private.storage_alert set files_alerted = 0 where id and files_alerted <> 0; end if;
end $function$;

-- private.trg_activity
CREATE OR REPLACE FUNCTION private.trg_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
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
end $function$;

-- private.trg_admin_alert
CREATE OR REPLACE FUNCTION private.trg_admin_alert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare t text;
begin
  if TG_TABLE_NAME = 'profiles' then
    -- Seulement quand l'adresse e-mail est confirmée (sinon on attend la confirmation).
    if new.status = 'pending' and (TG_OP = 'INSERT' or old.status is distinct from 'pending')
       and exists (select 1 from auth.users u where u.id = new.id and u.email_confirmed_at is not null) then
      perform private.signup_alert(new.id);
    end if;
  elsif TG_TABLE_NAME = 'users' then
    if old.email_confirmed_at is null and new.email_confirmed_at is not null then
      perform private.signup_alert(new.id);
    end if;
  elsif TG_TABLE_NAME = 'commission_members' then
    if new.status = 'pending' and (TG_OP = 'INSERT' or old.status is distinct from 'pending') then
      select name into t from public.commissions where id = new.commission_id;
      perform private.notify_admins('commissions', 'admin_com',
        coalesce(private.pname(new.user_id), 'Un membre') || ' demande à rejoindre la commission « ' || coalesce(t, '') || ' ».', new.user_id);
    end if;
  elsif TG_TABLE_NAME = 'gift_reports' then
    perform private.notify_admins('gifts', 'admin_gift',
      coalesce(private.pname(new.user_id), 'Un membre') || ' a signalé un don. Vérifie-le et envoie un remerciement.', new.user_id);
  elsif TG_TABLE_NAME = 'support_tickets' then
    if not coalesce(new.started_by_admin, false) then
      perform private.notify_admins('assistance', 'admin',
        'Nouvelle demande d''assistance de ' || coalesce(private.pname(new.member_id), 'un membre') || ' : ' || coalesce(new.subject, ''), new.member_id);
    end if;
  end if;
  return null;
exception when others then
  raise warning 'trg_admin_alert %: %', TG_TABLE_NAME, sqlerrm;
  return null;
end $function$;

-- private.trg_file_trash
CREATE OR REPLACE FUNCTION private.trg_file_trash()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare old_att jsonb := coalesce(old.attachments, '[]'::jsonb); new_att jsonb := '[]'::jsonb;
begin
  if TG_OP = 'UPDATE' then new_att := coalesce(new.attachments, '[]'::jsonb); end if;
  if old_att = new_att or jsonb_array_length(old_att) = 0 then return null; end if;
  insert into private.file_trash (bucket, path)
    select TG_ARGV[0], o->>'path' from jsonb_array_elements(old_att) o
     where coalesce(o->>'path', '') <> ''
       and not exists (select 1 from jsonb_array_elements(new_att) n where n->>'path' = o->>'path')
       and not exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = o->>'path')
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'trg_file_trash %: %', TG_TABLE_NAME, sqlerrm;
  return null;
end $function$;

-- private.trg_push
CREATE OR REPLACE FUNCTION private.trg_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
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
      case when new.kind in ('admin', 'admin_com', 'admin_gift', 'moderation') then 'admin' when new.kind = 'mgroup' then 'groups' when new.kind = 'meditation' then 'news' else 'dm' end,
      case when new.kind in ('admin', 'admin_com', 'admin_gift', 'moderation') then 'Administration' else 'École des Lumières' end, new.body,
      case new.kind when 'network' then '#/reseau' when 'mgroup' then '#/groupes' when 'meditation' then '#/meditations' when 'gift' then '#/dons'
        when 'admin' then '#/admin' when 'moderation' then '#/admin' when 'admin_com' then '#/commissions' when 'admin_gift' then '#/dons' else '#/accueil' end, null);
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
end $function$;

-- private.trg_welcome
CREATE OR REPLACE FUNCTION private.trg_welcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    insert into public.notifications (user_id, kind, body)
    values (new.id, 'welcome', 'Bienvenue ' || coalesce(nullif(new.prenoms, ''), '') || ' ! Ton compte est validé : tu peux maintenant entrer dans l''École des Lumières.');
  end if;
  return null;
exception when others then
  raise warning 'trg_welcome: %', sqlerrm; return null;
end $function$;

-- public.accept_privacy
CREATE OR REPLACE FUNCTION public.accept_privacy()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update public.profiles set privacy_accepted_at = coalesce(privacy_accepted_at, now()) where id = auth.uid()
$function$;

-- public.activity_seen_at
CREATE OR REPLACE FUNCTION public.activity_seen_at()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select seen_at from public.activity_seen where user_id = auth.uid()), (select created_at from public.profiles where id = auth.uid()));
$function$;

-- public.add_post_comment
CREATE OR REPLACE FUNCTION public.add_post_comment(p_item uuid, p_body text, p_parent uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare cid uuid; par public.post_comments; t text;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Écris ton commentaire.'; end if;
  if p_parent is not null then
    select * into par from public.post_comments where id = p_parent and item_id = p_item;
    if par.id is null then raise exception 'Commentaire introuvable.'; end if;
    if par.parent_id is not null then p_parent := par.parent_id; end if;
  end if;
  if (select count(*) from public.post_comments where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 8 then raise exception 'Doucement : attends un peu avant de commenter encore.'; end if;
  insert into public.post_comments (item_id, user_id, parent_id, body) values (p_item, auth.uid(), p_parent, left(trim(p_body), 2000)) returning id into cid;
  if par.id is not null and par.user_id <> auth.uid() then
    select title into t from public.library_items where id = p_item;
    insert into public.notifications (user_id, kind, body) values (par.user_id, 'post', left(private.pname(auth.uid()) || ' a répondu à ton commentaire sur « ' || coalesce(t, 'un post') || ' ».', 300));
  end if;
  return cid;
end $function$;

-- public.admin_start_thread
CREATE OR REPLACE FUNCTION public.admin_start_thread(recipients uuid[], subject text, body text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.auto_flag_group
CREATE OR REPLACE FUNCTION public.auto_flag_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.body ~* '\m(pute|putain|salope|connard|connasse|encul[ée]|niquer?|nique ta|ntm|fdp|porno\w*|bite|chatte|b[aâ]tard|p[ée]d[ée]|baise[rz]?|branle\w*|sexe)\M' then
    insert into public.reports (reporter_id, kind, ref_id, author_id, place, excerpt, attachments, reason)
      select null, 'group', new.id, new.sender_id, 'Commission : ' || c.name, left(new.body, 2000), new.attachments, 'Repéré automatiquement (mot inapproprié)'
        from public.commissions c where c.id = new.commission_id;
    perform public.notify_moderators('Un message avec des mots inappropriés a été repéré dans une commission. Ouvre Administration › Signalements.');
  end if;
  return new;
end $function$;

-- public.can_access_ticket
CREATE OR REPLACE FUNCTION public.can_access_ticket(tid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.support_tickets t where t.id = tid and t.member_id = auth.uid()) or public.can_staff_ticket(tid)
$function$;

-- public.can_manage_commission
CREATE OR REPLACE FUNCTION public.can_manage_commission(cid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_super() or public.has_perm('commissions')
      or exists (select 1 from public.commissions c where c.id = cid and c.leader_id = auth.uid())
$function$;

-- public.can_moderate_mgroup
CREATE OR REPLACE FUNCTION public.can_moderate_mgroup(gid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_mgroup_member(gid) and (public.is_mgroup_admin(gid) or public.is_super() or public.has_perm('moderation'));
$function$;

-- public.can_moderate_posts
CREATE OR REPLACE FUNCTION public.can_moderate_posts()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.has_perm('moderation') or public.has_perm('documents');
$function$;

-- public.can_read_commission
CREATE OR REPLACE FUNCTION public.can_read_commission(cid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_approved() and (public.can_manage_commission(cid)
      or exists (select 1 from public.commission_members m where m.commission_id = cid and m.user_id = auth.uid() and m.status = 'approved'))
$function$;

-- public.can_see
CREATE OR REPLACE FUNCTION public.can_see(vis jsonb, k text, owner uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() = owner or public.has_perm('members_edit') or coalesce((vis->>k)::boolean, false)
$function$;

-- public.can_staff_ticket
CREATE OR REPLACE FUNCTION public.can_staff_ticket(tid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.support_tickets t where t.id = tid and (
    public.is_super()
    or (public.has_perm('assistance') and (t.assigned_to is null or t.assigned_to = auth.uid()))
    or (public.has_perm('messages') and t.assigned_to = auth.uid())))
$function$;

-- public.can_use_chat_path
CREATE OR REPLACE FUNCTION public.can_use_chat_path(path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if public.has_perm('moderation') and exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = path) then return true; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'group' and parts[2] ~ '^[a-z0-9_-]{1,40}$' then return public.can_read_commission(parts[2]); end if;
  if parts[1] = 'mg' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.is_mgroup_member(parts[2]::uuid); end if;
  if parts[1] = 'gift' and parts[2] ~ '^[0-9a-f-]{36}$' then return auth.uid()::text = parts[2] or public.has_perm('gifts'); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2);
  end if;
  return false;
end $function$;

-- public.confirm_gift
CREATE OR REPLACE FUNCTION public.confirm_gift(p_id uuid, p_reply text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g public.gift_reports; msg text;
begin
  if not public.has_perm('gifts') then raise exception 'Action non autorisée.'; end if;
  select * into g from public.gift_reports where id = p_id;
  if g.id is null then raise exception 'Don introuvable'; end if;
  msg := coalesce(nullif(trim(p_reply), ''), 'Nous avons bien reçu ton don. Merci de tout cœur ! Que Dieu te bénisse abondamment 🙏');
  update public.gift_reports set status = 'confirmed', reply = left(msg, 2000), confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;
  insert into public.notifications (user_id, kind, body) values (g.user_id, 'gift', left('Soutenir l''œuvre : ' || msg, 1000));
end $function$;

-- public.create_mgroup
CREATE OR REPLACE FUNCTION public.create_mgroup(gname text, gdesc text, invitees uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

-- public.decide_commission_request
CREATE OR REPLACE FUNCTION public.decide_commission_request(cid text, uid uuid, approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  if approve then update public.commission_members set status = 'approved' where commission_id = cid and user_id = uid and status = 'pending';
  else delete from public.commission_members where commission_id = cid and user_id = uid and status = 'pending'; end if;
end $function$;

-- public.decide_mgroup_request
CREATE OR REPLACE FUNCTION public.decide_mgroup_request(p_id uuid, p_ok boolean, p_reply text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

-- public.delete_gift_report
CREATE OR REPLACE FUNCTION public.delete_gift_report(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.gift_reports where id = p_id and ((user_id = auth.uid() and status = 'new') or public.has_perm('gifts'));
end $function$;

-- public.delete_message
CREATE OR REPLACE FUNCTION public.delete_message(kind text, mid uuid, for_all boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer := 0;
begin
  if kind = 'dm' then
    if for_all then update public.dm_messages set deleted_all = true, body = '', attachments = '[]', pinned_all = false where id = mid and sender_id = auth.uid();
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
        where id = mid and public.is_mgroup_member(group_id) and (sender_id = auth.uid() or public.can_moderate_mgroup(group_id));
    else update public.mgroup_messages set hidden_for = array_append(hidden_for, auth.uid()) where id = mid and not (auth.uid() = any (hidden_for)) and public.is_mgroup_member(group_id); end if;
  else raise exception 'Type inconnu.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Tu ne peux pas supprimer ce message.'; end if;
end $function$;

-- public.delete_mgroup
CREATE OR REPLACE FUNCTION public.delete_mgroup(gid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.mgroups where id = gid and owner_id = auth.uid()) and not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  delete from public.mgroups where id = gid;
end $function$;

-- public.delete_post_comment
CREATE OR REPLACE FUNCTION public.delete_post_comment(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.post_comments where id = p_id and (user_id = auth.uid() or public.can_moderate_posts());
  if not found then raise exception 'Action non autorisée.'; end if;
end $function$;

-- public.delete_push_subscription
CREATE OR REPLACE FUNCTION public.delete_push_subscription(p_endpoint text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$function$;

-- public.edit_message
CREATE OR REPLACE FUNCTION public.edit_message(kind text, mid uuid, new_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.edit_post_comment
CREATE OR REPLACE FUNCTION public.edit_post_comment(p_id uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'Écris ton commentaire.'; end if;
  update public.post_comments set body = left(trim(p_body), 2000), edited_at = now() where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Tu ne peux modifier que tes propres commentaires.'; end if;
end $function$;

-- public.get_assistance_admins
CREATE OR REPLACE FUNCTION public.get_assistance_admins()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.is_super() or public.has_perm('assistance_manage')) then return; end if;
  return query select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'is_super', p.is_super,
      'assistance', p.is_super or coalesce((p.permissions->>'assistance')::boolean, false))
    from public.profiles p where p.role = 'admin' and p.status = 'approved' order by p.is_super desc, lower(p.nom);
end $function$;

-- public.get_commission_members
CREATE OR REPLACE FUNCTION public.get_commission_members(cid text)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_commission_meta
CREATE OR REPLACE FUNCTION public.get_commission_meta()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_approved() then return; end if;
  return query select jsonb_build_object('id', c.id, 'announce_only', c.announce_only, 'leader_id', c.leader_id,
    'leader', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = c.leader_id),
    'can_manage', public.can_manage_commission(c.id), 'can_read', public.can_read_commission(c.id)) from public.commissions c;
end $function$;

-- public.get_commission_requests
CREATE OR REPLACE FUNCTION public.get_commission_requests()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query
  select jsonb_build_object('commission_id', m.commission_id, 'user_id', m.user_id, 'created_at', m.created_at, 'nom', p.nom, 'prenoms', p.prenoms)
  from public.commission_members m join public.profiles p on p.id = m.user_id
  where m.status = 'pending' and public.can_manage_commission(m.commission_id) order by m.created_at;
end $function$;

-- public.get_conversation
CREATE OR REPLACE FUNCTION public.get_conversation(other uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare both_on boolean := private.receipts_on(auth.uid()) and private.receipts_on(other);
begin
  return query select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_all, 'group_pinned', m.pinned_all and not m.deleted_all,
      'status', case when m.sender_id = auth.uid() then private.dm_status(m) end,
      'played', m.sender_id = auth.uid() and m.played_at is not null and both_on,
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false))
    from public.dm_messages m
   where ((m.sender_id = auth.uid() and m.recipient_id = other) or (m.sender_id = other and m.recipient_id = auth.uid() and m.delivered))
     and not (auth.uid() = any (m.hidden_for))
   order by m.created_at limit 500;
end $function$;

-- public.get_counters
CREATE OR REPLACE FUNCTION public.get_counters()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'group_requests', case when public.has_perm('groups') then (select count(*) from public.mgroup_requests where status = 'pending') else 0 end,
    'gifts_new', case when public.has_perm('gifts') then (select count(*) from public.gift_reports where status = 'new') else 0 end,
    'reports', case when public.has_perm('moderation') then (select count(*) from public.reports where status = 'open') else 0 end,
    'mgroup_invites', (select count(*) from public.mgroup_members where user_id = me and status = 'invited'),
    'mgroup_unread', (select count(*) from public.mgroup_members mm join public.mgroup_messages m on m.group_id = mm.group_id
                       where mm.user_id = me and mm.status = 'joined' and m.created_at > mm.last_read_at and m.sender_id is distinct from me and not m.deleted_all));
end $function$;

-- public.get_directory
CREATE OR REPLACE FUNCTION public.get_directory()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_dm_meta
CREATE OR REPLACE FUNCTION public.get_dm_meta(other uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare st text := public.net_state(other); sent integer;
begin
  select count(*) into sent from public.dm_messages where sender_id = auth.uid() and recipient_id = other and phase = 'pre';
  return jsonb_build_object('state', st, 'remaining', greatest(0, 10 - sent));
end $function$;

-- public.get_gift_reports
CREATE OR REPLACE FUNCTION public.get_gift_reports()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select g.*, p.nom, p.prenoms, p.photo_path, (g.user_id = auth.uid()) as mine,
           (select trim(coalesce(c.prenoms, '') || ' ' || coalesce(c.nom, '')) from public.profiles c where c.id = g.confirmed_by) as confirmed_by_name
    from public.gift_reports g join public.profiles p on p.id = g.user_id
    where g.user_id = auth.uid() or public.has_perm('gifts')
    order by g.created_at desc limit 200) x;
$function$;

-- public.get_group_messages
CREATE OR REPLACE FUNCTION public.get_group_messages(cid text)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_marked_messages
CREATE OR REPLACE FUNCTION public.get_marked_messages()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_members_export
CREATE OR REPLACE FUNCTION public.get_members_export()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_mgroup_members
CREATE OR REPLACE FUNCTION public.get_mgroup_members(gid uuid)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'role', mm.role, 'status', mm.status,
      'photo_path', case when public.can_see(p.visibility, 'photo', p.id) then p.photo_path end)
  from public.mgroup_members mm join public.profiles p on p.id = mm.user_id
  where mm.group_id = gid and public.is_mgroup_member(gid)
  order by mm.status = 'joined' desc, mm.role = 'admin' desc, p.nom
$function$;

-- public.get_mgroup_messages
CREATE OR REPLACE FUNCTION public.get_mgroup_messages(gid uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_mgroup_requests
CREATE OR REPLACE FUNCTION public.get_mgroup_requests()
 RETURNS SETOF mgroup_requests
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select * from public.mgroup_requests
   where user_id = auth.uid() or public.is_super() or public.has_perm('groups')
   order by created_at desc limit 200;
$function$;

-- public.get_my_mgroups
CREATE OR REPLACE FUNCTION public.get_my_mgroups()
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'owner_id', g.owner_id, 'created_at', g.created_at, 'last_at', g.last_at,
      'status', mm.status, 'role', mm.role, 'invited_by', public.my_name_of(mm.invited_by),
      'members', (select count(*) from public.mgroup_members x where x.group_id = g.id and x.status = 'joined'),
      'unread', case when mm.status = 'joined' then (select count(*) from public.mgroup_messages m where m.group_id = g.id and m.created_at > mm.last_read_at and m.sender_id is distinct from auth.uid() and not m.deleted_all) else 0 end,
      'last', (select jsonb_build_object('body', case when m.deleted_all then '' else m.body end, 'att', m.attachments->0, 'mine', m.sender_id = auth.uid(),
                 'who', (select p.prenoms from public.profiles p where p.id = m.sender_id), 'at', m.created_at)
                 from public.mgroup_messages m where m.group_id = g.id and mm.status = 'joined' and not (auth.uid() = any (m.hidden_for)) order by m.created_at desc limit 1))
  from public.mgroup_members mm join public.mgroups g on g.id = mm.group_id
  where mm.user_id = auth.uid() and public.is_approved()
  order by mm.status = 'invited' desc, g.last_at desc
$function$;

-- public.get_my_tickets
CREATE OR REPLACE FUNCTION public.get_my_tickets()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query select jsonb_build_object('id', t.id, 'subject', t.subject, 'status', t.status, 'created_at', t.created_at,
      'last_message_at', t.last_message_at, 'from_team', t.started_by_admin,
      'unread', coalesce(t.last_admin_msg_at > coalesce(t.member_read_at, '-infinity'::timestamptz), false))
    from public.support_tickets t where t.member_id = auth.uid() order by t.last_message_at desc;
end $function$;

-- public.get_network
CREATE OR REPLACE FUNCTION public.get_network()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      'last_at', l.created_at,
      'last_mine', l.sender_id = auth.uid(),
      'last_status', case when l.sender_id = auth.uid() then private.dm_status(l) end,
      'last_body', case when l.deleted_all then 'Message supprimé' else left(l.body, 90) end,
      'last_att', case when l.deleted_all then null else (select jsonb_build_object('mime', a->>'mime', 'name', a->>'name', 'dur', a->'dur') from jsonb_array_elements(l.attachments) a limit 1) end)
  from others o join public.profiles p on p.id = o.oid
  left join lateral (select m.* from public.dm_messages m
     where ((m.sender_id = auth.uid() and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered))
       and not (auth.uid() = any (m.hidden_for))
     order by m.created_at desc limit 1) l on true
  where p.status = 'approved';
end $function$;

-- public.get_post_comments
CREATE OR REPLACE FUNCTION public.get_post_comments(p_item uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when not public.is_approved() then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at, 'edited_at', c.edited_at,
    'user_id', c.user_id, 'mine', c.user_id = auth.uid(),
    'author', jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'photo_path', p.photo_path),
    'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
    'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
  ) order by c.created_at), '[]'::jsonb) end
  from public.post_comments c join public.profiles p on p.id = c.user_id where c.item_id = p_item;
$function$;

-- public.get_post_social
CREATE OR REPLACE FUNCTION public.get_post_social(item_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when not public.is_approved() then '{}'::jsonb else coalesce(jsonb_object_agg(i::text, jsonb_build_object(
    'reactions', coalesce((select jsonb_object_agg(emoji, n) from (select emoji, count(*) n from public.post_reactions where item_id = i group by emoji) t), '{}'::jsonb),
    'mine', (select emoji from public.post_reactions where item_id = i and user_id = auth.uid()),
    'comments', (select count(*) from public.post_comments where item_id = i))), '{}'::jsonb) end
  from unnest(item_ids[1:200]) i;
$function$;

-- public.get_prayer_requests
CREATE OR REPLACE FUNCTION public.get_prayer_requests()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.get_push_prefs
CREATE OR REPLACE FUNCTION public.get_push_prefs()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select json_build_object(
    'dm', coalesce(p.dm, true), 'groups', coalesce(p.groups, true), 'news', coalesce(p.news, true), 'meetings', coalesce(p.meetings, true),
    'devices', (select count(*) from public.push_subscriptions s where s.user_id = auth.uid()))
  from (select 1) x left join public.push_prefs p on p.user_id = auth.uid();
$function$;

-- public.get_staff_messages
CREATE OR REPLACE FUNCTION public.get_staff_messages(tid uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_staff_ticket(tid) then return; end if;
  return query select jsonb_build_object('id', m.id, 'from_member', m.from_member, 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_all, 'own', m.sender_id = auth.uid(),
      'sender', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = m.sender_id),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false))
    from public.support_messages m where m.ticket_id = tid and not (auth.uid() = any (m.hidden_for)) order by m.created_at;
end $function$;

-- public.get_staff_tickets
CREATE OR REPLACE FUNCTION public.get_staff_tickets()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query select jsonb_build_object('id', t.id, 'subject', t.subject, 'status', t.status, 'created_at', t.created_at,
      'last_message_at', t.last_message_at, 'started_by_admin', t.started_by_admin, 'assigned_to', t.assigned_to,
      'mine', t.assigned_to = auth.uid(),
      'member', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = t.member_id),
      'handler', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = t.assigned_to),
      'last_from_member', (select m.from_member from public.support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1))
    from public.support_tickets t where public.can_staff_ticket(t.id) order by t.last_message_at desc limit 300;
end $function$;

-- public.get_storage_alert
CREATE OR REPLACE FUNCTION public.get_storage_alert()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  return (select json_build_object('enabled', enabled, 'threshold', threshold) from private.storage_alert where id);
end $function$;

-- public.get_storage_history
CREATE OR REPLACE FUNCTION public.get_storage_history(p_days integer DEFAULT 90)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  return coalesce((select json_agg(json_build_object('day', day, 'db', db_bytes, 'files', files_bytes, 'count', files_count, 'members', members) order by day)
    from private.storage_history where day >= current_date - least(greatest(coalesce(p_days, 90), 7), 400)), '[]'::json);
end $function$;

-- public.get_storage_usage
CREATE OR REPLACE FUNCTION public.get_storage_usage()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  return json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'files_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'files_count', (select count(*) from storage.objects),
    'buckets', (select coalesce(json_object_agg(bucket_id, b), '{}'::json) from (
       select bucket_id, json_build_object('bytes', sum((metadata->>'size')::bigint), 'count', count(*)) b from storage.objects group by bucket_id) x),
    'members', (select count(*) from public.profiles where status = 'approved'));
end $function$;

-- public.get_ticket_messages
CREATE OR REPLACE FUNCTION public.get_ticket_messages(tid uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.support_tickets where id = tid and member_id = auth.uid()) then return; end if;
  return query select jsonb_build_object('id', m.id, 'mine', m.from_member, 'body', m.body, 'attachments', m.attachments, 'created_at', m.created_at,
      'edited_at', m.edited_at, 'deleted', m.deleted_all, 'own', m.sender_id = auth.uid(),
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'support' and um.ref_id = m.id), false))
    from public.support_messages m where m.ticket_id = tid and not (auth.uid() = any (m.hidden_for)) order by m.created_at;
end $function$;

-- public.handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); fullname text;
begin
  fullname := coalesce(m->>'full_name', m->>'name', '');
  insert into public.profiles (id, email, nom, prenoms)
  values (new.id, new.email,
    left(coalesce(nullif(m->>'nom', ''), nullif(m->>'family_name', ''), ''), 80),
    left(coalesce(nullif(m->>'prenoms', ''), nullif(m->>'given_name', ''), fullname), 120));
  return new;
end $function$;

-- public.has_perm
CREATE OR REPLACE FUNCTION public.has_perm(k text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and status = 'approved'
                   and (is_super or coalesce((permissions->>k)::boolean, false)))
$function$;

-- public.invite_mgroup
CREATE OR REPLACE FUNCTION public.invite_mgroup(gid uuid, users uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'Seuls les responsables du groupe peuvent inviter.'; end if;
  return public.mgroup_invite_internal(gid, users);
end $function$;

-- public.is_admin
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved')
$function$;

-- public.is_approved
CREATE OR REPLACE FUNCTION public.is_approved()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved')
$function$;

-- public.is_intercessor
CREATE OR REPLACE FUNCTION public.is_intercessor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.commission_members
                 where commission_id = 'intercesseurs' and user_id = auth.uid() and status = 'approved')
$function$;

-- public.is_med_owner
CREATE OR REPLACE FUNCTION public.is_med_owner(mid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.meditations where id = mid and owner_id = auth.uid())
$function$;

-- public.is_mgroup_admin
CREATE OR REPLACE FUNCTION public.is_mgroup_admin(gid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_approved() and exists (select 1 from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'joined' and role = 'admin')
$function$;

-- public.is_mgroup_member
CREATE OR REPLACE FUNCTION public.is_mgroup_member(gid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_approved() and exists (select 1 from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'joined')
$function$;

-- public.is_super
CREATE OR REPLACE FUNCTION public.is_super()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and is_super and role = 'admin' and status = 'approved')
$function$;

-- public.leave_mgroup
CREATE OR REPLACE FUNCTION public.leave_mgroup(gid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.mgroup_members where group_id = gid and user_id = auth.uid();
  if not exists (select 1 from public.mgroup_members where group_id = gid and role = 'admin' and status = 'joined') then
    update public.mgroup_members set role = 'admin' where (group_id, user_id) = (select group_id, user_id from public.mgroup_members where group_id = gid and status = 'joined' order by created_at limit 1);
  end if;
  if not exists (select 1 from public.mgroup_members where group_id = gid and status = 'joined') then delete from public.mgroups where id = gid; end if;
end $function$;

-- public.like_comment
CREATE OR REPLACE FUNCTION public.like_comment(p_id uuid, p_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if p_on then insert into public.comment_likes (comment_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  else delete from public.comment_likes where comment_id = p_id and user_id = auth.uid(); end if;
end $function$;

-- public.log_donation_change
CREATE OR REPLACE FUNCTION public.log_donation_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.updated_by := auth.uid(); new.updated_at := now();
  insert into public.donation_audit (changed_by, old_data, new_data) values (auth.uid(), to_jsonb(old), to_jsonb(new));
  return new;
end $function$;

-- public.log_export
CREATE OR REPLACE FUNCTION public.log_export(nb integer, fields jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_perm('export') then raise exception 'action non autorisée'; end if;
  insert into public.export_audit (exported_by, nb, fields) values (auth.uid(), nb, fields);
end $function$;

-- public.manage_mgroup_member
CREATE OR REPLACE FUNCTION public.manage_mgroup_member(gid uuid, uid uuid, action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  if uid = auth.uid() then raise exception 'Utilise « Quitter le groupe ».'; end if;
  if action = 'remove' then delete from public.mgroup_members where group_id = gid and user_id = uid;
  elsif action = 'admin' then update public.mgroup_members set role = 'admin' where group_id = gid and user_id = uid and status = 'joined';
  elsif action = 'member' then update public.mgroup_members set role = 'member' where group_id = gid and user_id = uid;
  else raise exception 'Action inconnue.'; end if;
end $function$;

-- public.mark_activity_seen
CREATE OR REPLACE FUNCTION public.mark_activity_seen()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.activity_seen (user_id, seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set seen_at = now();
$function$;

-- public.mark_dm_played
CREATE OR REPLACE FUNCTION public.mark_dm_played(mid uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ update public.dm_messages set played_at = now(), read_at = coalesce(read_at, now()), received_at = coalesce(received_at, now())
       where id = mid and recipient_id = auth.uid() and delivered and played_at is null $function$;

-- public.mark_dm_read
CREATE OR REPLACE FUNCTION public.mark_dm_read(other uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ update public.dm_messages set read_at = now(), received_at = coalesce(received_at, now())
       where sender_id = other and recipient_id = auth.uid() and delivered and read_at is null $function$;

-- public.mark_dm_received
CREATE OR REPLACE FUNCTION public.mark_dm_received()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ update public.dm_messages set received_at = now() where recipient_id = auth.uid() and delivered and received_at is null $function$;

-- public.mark_notifications_read
CREATE OR REPLACE FUNCTION public.mark_notifications_read()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null
$function$;

-- public.mark_ticket_read
CREATE OR REPLACE FUNCTION public.mark_ticket_read(tid uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update public.support_tickets set member_read_at = now() where id = tid and member_id = auth.uid()
$function$;

-- public.med_shared_with_me
CREATE OR REPLACE FUNCTION public.med_shared_with_me(mid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.meditation_shares where meditation_id = mid and user_id = auth.uid())
$function$;

-- public.member_reply
CREATE OR REPLACE FUNCTION public.member_reply(tid uuid, body text, attachments jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.support_tickets where id = tid and member_id = auth.uid()) then raise exception 'action non autorisée'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'support/' || tid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.support_messages (ticket_id, sender_id, from_member, body, attachments) values (tid, auth.uid(), true, left(coalesce(trim(body),''),5000), coalesce(attachments,'[]'));
  update public.support_tickets set last_message_at = now(), status = 'open', member_read_at = now() where id = tid;
end $function$;

-- public.mgroup_invite_internal
CREATE OR REPLACE FUNCTION public.mgroup_invite_internal(gid uuid, users uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.my_name
CREATE OR REPLACE FUNCTION public.my_name()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select trim(prenoms || ' ' || nom) from public.profiles where id = auth.uid()
$function$;

-- public.my_name_of
CREATE OR REPLACE FUNCTION public.my_name_of(uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select trim(prenoms || ' ' || nom) from public.profiles where id = uid
$function$;

-- public.net_invite
CREATE OR REPLACE FUNCTION public.net_invite(target uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.net_remove
CREATE OR REPLACE FUNCTION public.net_remove(other uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.network_pairs set a_in = a_in and not (auth.uid() < other), b_in = b_in and not (auth.uid() > other), updated_at = now()
   where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other) and status = 'accepted';
end $function$;

-- public.net_respond
CREATE OR REPLACE FUNCTION public.net_respond(from_user uuid, accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.net_state
CREATE OR REPLACE FUNCTION public.net_state(other uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.network_pairs; im_lo boolean := (auth.uid() < other); me_in boolean; me_hidden boolean;
begin
  select * into r from public.network_pairs where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other);
  if not found then return 'none'; end if;
  me_in := case when im_lo then r.a_in else r.b_in end;
  me_hidden := case when im_lo then r.a_hidden else r.b_hidden end;
  if r.status = 'accepted' then return case when me_in then 'network' else 'removed' end; end if;
  if r.inviter = auth.uid() then return 'sent'; end if;
  return case when me_hidden then 'none' else 'incoming' end;
end $function$;

-- public.notify_moderators
CREATE OR REPLACE FUNCTION public.notify_moderators(msg text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.notifications (user_id, kind, body)
  select id, 'moderation', msg from public.profiles
   where role = 'admin' and status = 'approved' and (is_super or coalesce((permissions->>'moderation')::boolean, false));
$function$;

-- public.open_ticket
CREATE OR REPLACE FUNCTION public.open_ticket(subject text, body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.pin_dm_message
CREATE OR REPLACE FUNCTION public.pin_dm_message(mid uuid, pin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.dm_messages set pinned_all = pin
   where id = mid and not deleted_all and (sender_id = auth.uid() or (recipient_id = auth.uid() and delivered));
  if not found then raise exception 'Action non autorisée.'; end if;
end $function$;

-- public.pin_group_message
CREATE OR REPLACE FUNCTION public.pin_group_message(mid uuid, pin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cid text;
begin
  select commission_id into cid from public.commission_messages where id = mid;
  if cid is null or not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  update public.commission_messages set pinned = pin where id = mid;
end $function$;

-- public.pin_mgroup_message
CREATE OR REPLACE FUNCTION public.pin_mgroup_message(mid uuid, pin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare gid uuid;
begin
  select group_id into gid from public.mgroup_messages where id = mid;
  if gid is null or not public.can_moderate_mgroup(gid) then raise exception 'action non autorisée'; end if;
  update public.mgroup_messages set pinned = pin where id = mid;
end $function$;

-- public.protect_profile
CREATE OR REPLACE FUNCTION public.protect_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.push_config
CREATE OR REPLACE FUNCTION public.push_config()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
  select json_build_object('secret', secret, 'vapid_public', vapid_public, 'vapid_private', vapid_private, 'subject', subject) from private.push_config where id = 1;
$function$;

-- public.react_post
CREATE OR REPLACE FUNCTION public.react_post(p_item uuid, p_emoji text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if p_emoji is null or p_emoji = '' then delete from public.post_reactions where item_id = p_item and user_id = auth.uid(); return; end if;
  insert into public.post_reactions (item_id, user_id, emoji) values (p_item, auth.uid(), p_emoji)
    on conflict (item_id, user_id) do update set emoji = excluded.emoji, created_at = now();
end $function$;

-- public.release_ticket
CREATE OR REPLACE FUNCTION public.release_ticket(tid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set assigned_to = null where id = tid and (assigned_to = auth.uid() or public.is_super());
end $function$;

-- public.release_tickets_on_revoke
CREATE OR REPLACE FUNCTION public.release_tickets_on_revoke()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not new.is_super and (new.role <> 'admin' or new.status <> 'approved'
      or (not coalesce((new.permissions->>'assistance')::boolean, false) and not coalesce((new.permissions->>'messages')::boolean, false))) then
    update public.support_tickets set assigned_to = null where assigned_to = new.id and status = 'open';
  end if;
  return new;
end $function$;

-- public.remove_commission_member
CREATE OR REPLACE FUNCTION public.remove_commission_member(cid text, uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  delete from public.commission_members where commission_id = cid and user_id = uid;
  update public.commissions set leader_id = null where id = cid and leader_id = uid;
end $function$;

-- public.report_content
CREATE OR REPLACE FUNCTION public.report_content(kind text, ref uuid, reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.report_gift
CREATE OR REPLACE FUNCTION public.report_gift(p_kind text, p_amount text, p_method text, p_note text, p_attachments jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare gid uuid; who text; admins uuid[];
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Action non autorisée.'; end if;
  if coalesce(trim(p_note), '') = '' and coalesce(trim(p_amount), '') = '' and coalesce(jsonb_array_length(p_attachments), 0) = 0 then
    raise exception 'Écris quelques mots ou joins une preuve (photo, capture, document).';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_attachments, '[]'::jsonb)) x where x->>'path' not like 'gift/' || auth.uid() || '/%') then raise exception 'Fichier non autorisé.'; end if;
  insert into public.gift_reports (user_id, kind, amount, method, note, attachments)
    values (auth.uid(), case when p_kind = 'other' then 'other' else 'money' end, left(coalesce(p_amount, ''), 80), left(coalesce(p_method, ''), 120), left(coalesce(p_note, ''), 3000), coalesce(p_attachments, '[]'::jsonb))
    returning id into gid;
  who := private.pname(auth.uid());
  select coalesce(array_agg(id), '{}') into admins from public.profiles
    where status = 'approved' and id <> auth.uid() and (is_super or (role = 'admin' and coalesce((permissions->>'gifts')::boolean, false)));
  perform private.push_send(admins, 'dm', 'Soutenir l''œuvre', who || ' a signalé un don' || coalesce(' : ' || nullif(trim(p_amount), ''), ''), '#/dons', 'gift');
  return gid;
end $function$;

-- public.request_mgroup
CREATE OR REPLACE FUNCTION public.request_mgroup(p_nom text, p_prenoms text, p_ministere text, p_name text, p_desc text, p_motivation text, p_invitees uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

-- public.respond_mgroup
CREATE OR REPLACE FUNCTION public.respond_mgroup(gid uuid, accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if accept then update public.mgroup_members set status = 'joined', last_read_at = now() where group_id = gid and user_id = auth.uid() and status = 'invited';
  else delete from public.mgroup_members where group_id = gid and user_id = auth.uid() and status = 'invited'; end if;
end $function$;

-- public.save_push_subscription
CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and status in ('approved', 'pending')) then
    raise exception 'Action non autorisée.'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Abonnement invalide'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, ua)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, updated_at = now();
end $function$;

-- public.send_dm
CREATE OR REPLACE FUNCTION public.send_dm(recipient uuid, body text, attachments jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.send_group_message
CREATE OR REPLACE FUNCTION public.send_group_message(cid text, body text, attachments jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mid uuid;
begin
  if not public.can_read_commission(cid) then raise exception 'action non autorisée'; end if;
  if (select announce_only from public.commissions where id = cid) and not public.can_manage_commission(cid) then
    raise exception 'Ce groupe est en mode annonces : seuls les responsables peuvent écrire pour le moment.'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'group/' || cid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.commission_messages (commission_id, sender_id, body, attachments) values (cid, auth.uid(), left(coalesce(trim(body),''),5000), coalesce(attachments,'[]')) returning id into mid;
  return mid;
end $function$;

-- public.send_mgroup_message
CREATE OR REPLACE FUNCTION public.send_mgroup_message(gid uuid, body text, attachments jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.send_test_push
CREATE OR REPLACE FUNCTION public.send_test_push()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if auth.uid() is null then raise exception 'Action non autorisée.'; end if;
  perform private.push_send(array[auth.uid()], 'test', 'École des Lumières', 'Les notifications fonctionnent sur cet appareil 🙏', '#/accueil', 'test');
end $function$;

-- public.set_assistance_access
CREATE OR REPLACE FUNCTION public.set_assistance_access(uid uuid, allow boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.is_super() or public.has_perm('assistance_manage')) then raise exception 'action non autorisée'; end if;
  if not exists (select 1 from public.profiles where id = uid and role = 'admin' and status = 'approved' and not is_super) then raise exception 'Cible invalide.'; end if;
  perform set_config('app.perm_ok', '1', true);
  update public.profiles set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('assistance', allow) where id = uid;
end $function$;

-- public.set_commission_announce_only
CREATE OR REPLACE FUNCTION public.set_commission_announce_only(cid text, v boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_manage_commission(cid) then raise exception 'action non autorisée'; end if;
  update public.commissions set announce_only = v where id = cid;
end $function$;

-- public.set_commission_leader
CREATE OR REPLACE FUNCTION public.set_commission_leader(cid text, uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.is_super() or public.has_perm('commissions')) then raise exception 'action non autorisée'; end if;
  if uid is not null then
    if not exists (select 1 from public.profiles where id = uid and status = 'approved') then raise exception 'Membre invalide.'; end if;
    insert into public.commission_members (commission_id, user_id, status) values (cid, uid, 'approved')
      on conflict (commission_id, user_id) do update set status = 'approved';
  end if;
  update public.commissions set leader_id = uid where id = cid;
end $function$;

-- public.set_mark
CREATE OR REPLACE FUNCTION public.set_mark(kind text, ref uuid, pin boolean DEFAULT NULL::boolean, star boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.user_marks;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  insert into public.user_marks (user_id, kind, ref_id) values (auth.uid(), kind, ref) on conflict do nothing;
  update public.user_marks set pinned = coalesce(pin, pinned), starred = coalesce(star, starred), updated_at = now()
   where user_id = auth.uid() and user_marks.kind = set_mark.kind and ref_id = ref returning * into r;
  if not r.pinned and not r.starred then delete from public.user_marks where user_id = auth.uid() and user_marks.kind = set_mark.kind and ref_id = ref; end if;
end $function$;

-- public.set_member_status
CREATE OR REPLACE FUNCTION public.set_member_status(uid uuid, new_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new_status not in ('pending','approved','rejected') then raise exception 'statut invalide'; end if;
  if not public.has_perm('members_approve') then raise exception 'action non autorisée'; end if;
  if uid = auth.uid() then raise exception 'action non autorisée'; end if;
  if not public.is_super() and exists (select 1 from public.profiles where id = uid and (role = 'admin' or is_super)) then
    raise exception 'action non autorisée';
  end if;
  perform set_config('app.status_ok', '1', true);
  update public.profiles set status = new_status where id = uid;
end $function$;

-- public.set_prayer_status
CREATE OR REPLACE FUNCTION public.set_prayer_status(rid uuid, new_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new_status not in ('open','answered') then raise exception 'statut invalide'; end if;
  update public.prayer_requests set status = new_status
   where id = rid and (author_id = auth.uid() or public.has_perm('prayers') or public.is_intercessor());
end $function$;

-- public.set_push_prefs
CREATE OR REPLACE FUNCTION public.set_push_prefs(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Action non autorisée.'; end if;
  insert into public.push_prefs (user_id, dm, groups, news, meetings)
    values (auth.uid(), coalesce((p->>'dm')::boolean, true), coalesce((p->>'groups')::boolean, true), coalesce((p->>'news')::boolean, true), coalesce((p->>'meetings')::boolean, true))
    on conflict (user_id) do update set dm = excluded.dm, groups = excluded.groups, news = excluded.news, meetings = excluded.meetings;
end $function$;

-- public.set_read_receipts
CREATE OR REPLACE FUNCTION public.set_read_receipts(p_on boolean)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ update public.profiles set read_receipts = coalesce(p_on, true) where id = auth.uid() $function$;

-- public.set_storage_alert
CREATE OR REPLACE FUNCTION public.set_storage_alert(p_enabled boolean, p_threshold integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  update private.storage_alert set enabled = coalesce(p_enabled, true),
    threshold = least(greatest(coalesce(p_threshold, 80), 30), 99), db_alerted = 0, files_alerted = 0 where id;
  perform private.storage_snapshot();
end $function$;

-- public.set_ticket_status
CREATE OR REPLACE FUNCTION public.set_ticket_status(tid uuid, st text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if st not in ('open','closed') or not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set status = st where id = tid;
end $function$;

-- public.share_meditation
CREATE OR REPLACE FUNCTION public.share_meditation(mid uuid, users uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

-- public.staff_reply
CREATE OR REPLACE FUNCTION public.staff_reply(tid uuid, body text, attachments jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  if coalesce(trim(body),'') = '' and jsonb_array_length(coalesce(attachments,'[]')) = 0 then raise exception 'Message vide.'; end if;
  if not public.valid_attachments(coalesce(attachments,'[]'), 'support/' || tid || '/') then raise exception 'Pièce jointe invalide.'; end if;
  insert into public.support_messages (ticket_id, sender_id, from_member, body, attachments) values (tid, auth.uid(), false, left(coalesce(trim(body),''),5000), coalesce(attachments,'[]'));
  update public.support_tickets set last_message_at = now(), last_admin_msg_at = now(), status = 'open',
         assigned_to = case when assigned_to is null and not public.is_super() then auth.uid() else assigned_to end
   where id = tid;
end $function$;

-- public.take_file_trash
CREATE OR REPLACE FUNCTION public.take_file_trash()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare r json;
begin
  with d as (
    delete from private.file_trash where (bucket, path) in (select bucket, path from private.file_trash order by queued_at limit 500)
    returning bucket, path)
  select coalesce(json_agg(json_build_object('bucket', bucket, 'path', path)), '[]'::json) into r from d;
  return r;
end $function$;

-- public.take_ticket
CREATE OR REPLACE FUNCTION public.take_ticket(tid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_perm('assistance') or not public.can_staff_ticket(tid) then raise exception 'action non autorisée'; end if;
  update public.support_tickets set assigned_to = auth.uid() where id = tid and assigned_to is null;
end $function$;

-- public.update_mgroup
CREATE OR REPLACE FUNCTION public.update_mgroup(gid uuid, gname text, gdesc text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_mgroup_admin(gid) then raise exception 'action non autorisée'; end if;
  update public.mgroups set name = left(trim(gname), 80), description = left(coalesce(trim(gdesc), ''), 300) where id = gid;
end $function$;

-- public.valid_attachments
CREATE OR REPLACE FUNCTION public.valid_attachments(att jsonb, prefix text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select att is not null and jsonb_typeof(att) = 'array' and jsonb_array_length(att) <= 3
     and not exists (select 1 from jsonb_array_elements(att) a where left(coalesce(a->>'path',''), length(prefix)) <> prefix)
$function$;
