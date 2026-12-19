-- v21 : l'alerte « nouvelle inscription » reste tant que la personne n'est pas acceptée ou refusée.
-- 1) L'alerte garde l'id du nouveau membre (other_id) et la notification téléphone a une étiquette
--    'signup-<id>' : les rappels remplacent la précédente au lieu de s'empiler.
-- 2) Rappel sur le téléphone toutes les 3 h (de 7 h à 21 h GMT) tant que la demande attend (14 jours max).
-- 3) Dès que la personne est acceptée ou refusée, l'alerte disparaît pour tous les administrateurs.

create or replace function private.signup_alert(uid uuid)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare p public.profiles; nm text;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null or p.status <> 'pending' then return; end if;
  if exists (select 1 from public.notifications where kind = 'admin' and other_id = uid) then return; end if;
  nm := nullif(trim(coalesce(p.prenoms, '') || ' ' || coalesce(p.nom, '')), '');
  insert into public.notifications (user_id, kind, body, other_id)
  select u, 'admin', left('Nouvelle inscription : ' || coalesce(nm, coalesce(p.email, 'un nouveau membre')) || ' attend ta validation dans Administration.', 300), uid
    from unnest(private.admin_ids('members_approve')) u where u is distinct from uid;
end $$;

-- étiquette de la notification téléphone pour les alertes d'inscription
create or replace function private.trg_push()
returns trigger language plpgsql security definer set search_path to 'public', 'private' as $$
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
        when 'admin' then '#/admin' when 'moderation' then '#/admin' when 'admin_com' then '#/commissions' when 'admin_gift' then '#/dons' else '#/accueil' end,
      case when new.kind = 'admin' and new.other_id is not null then 'signup-' || new.other_id end);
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

-- rappels tant que la demande attend
create or replace function private.signup_reminders()
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare p record; nm text;
begin
  if extract(hour from now() at time zone 'UTC') not between 7 and 21 then return; end if;
  for p in
    select pr.id, pr.nom, pr.prenoms, pr.email from public.profiles pr join auth.users u on u.id = pr.id
     where pr.status = 'pending' and u.email_confirmed_at is not null
       and u.email_confirmed_at < now() - interval '2 hours 50 minutes'
       and u.email_confirmed_at > now() - interval '14 days'
  loop
    nm := coalesce(nullif(trim(coalesce(p.prenoms, '') || ' ' || coalesce(p.nom, '')), ''), p.email, 'Un nouveau membre');
    perform private.push_send(private.admin_ids('members_approve'), 'admin', 'Administration',
      'Rappel : ' || nm || ' attend toujours ta validation. Ouvre Administration pour l''accepter.', '#/admin', 'signup-' || p.id);
  end loop;
end $$;

-- l'alerte disparaît dès que la demande est traitée (ou le compte supprimé)
create or replace function private.trg_signup_done()
returns trigger language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  if TG_OP = 'DELETE' or new.status <> 'pending' then
    delete from public.notifications where kind = 'admin' and other_id = old.id;
  end if;
  return null;
exception when others then
  raise warning 'trg_signup_done: %', sqlerrm;
  return null;
end $$;

drop trigger if exists edl_signup_done on public.profiles;
create trigger edl_signup_done after update of status or delete on public.profiles
  for each row when (old.status = 'pending') execute function private.trg_signup_done();

revoke all on function private.signup_reminders() from public, anon, authenticated;
revoke all on function private.trg_signup_done() from public, anon, authenticated;

select cron.unschedule('edl-signup-reminders') where exists (select 1 from cron.job where jobname = 'edl-signup-reminders');
select cron.schedule('edl-signup-reminders', '0 */3 * * *', 'select private.signup_reminders()');

-- la demande déjà en attente : rattacher son alerte existante au membre
update public.notifications n set other_id = pr.id
  from public.profiles pr
 where n.kind = 'admin' and n.other_id is null and pr.status = 'pending'
   and n.body like 'Nouvelle inscription : %' and n.body like '%' || coalesce(nullif(trim(coalesce(pr.prenoms, '') || ' ' || coalesce(pr.nom, '')), ''), pr.email) || ' attend%';
