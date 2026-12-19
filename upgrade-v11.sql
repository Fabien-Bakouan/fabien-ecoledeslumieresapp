-- v11 : notifications (dans le site + sur téléphone) pour les administrateurs qui ont le droit d'agir.
create or replace function private.admin_ids(perm text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select array_agg(id) from public.profiles
   where role = 'admin' and status = 'approved' and (is_super or coalesce((permissions->>perm)::boolean, false));
$$;

create or replace function private.notify_admins(perm text, k text, msg text, skip uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, body)
  select u, k, left(msg, 300) from unnest(private.admin_ids(perm)) u where u is distinct from skip;
$$;

create or replace function private.trg_admin_alert() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare nm text; t text;
begin
  if TG_TABLE_NAME = 'profiles' then
    if new.status = 'pending' and (TG_OP = 'INSERT' or old.status is distinct from 'pending') then
      nm := nullif(trim(coalesce(new.prenoms, '') || ' ' || coalesce(new.nom, '')), '');
      perform private.notify_admins('members_approve', 'admin',
        'Nouvelle inscription : ' || coalesce(nm, coalesce(new.email, 'un nouveau membre')) || ' attend ta validation dans Administration.', new.id);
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
end $$;

drop trigger if exists admin_alert on public.profiles;
create trigger admin_alert after insert or update of status on public.profiles for each row execute function private.trg_admin_alert();
drop trigger if exists admin_alert on public.commission_members;
create trigger admin_alert after insert or update of status on public.commission_members for each row execute function private.trg_admin_alert();
drop trigger if exists admin_alert on public.gift_reports;
create trigger admin_alert after insert on public.gift_reports for each row execute function private.trg_admin_alert();
drop trigger if exists admin_alert on public.support_tickets;
create trigger admin_alert after insert on public.support_tickets for each row execute function private.trg_admin_alert();

-- Le téléphone : ces alertes partent toujours (catégorie « admin », non désactivable) et ouvrent la bonne page.
do $do$
declare d text := pg_get_functiondef('private.trg_push'::regproc);
begin
  d := replace(d, $a$case new.kind when 'mgroup' then 'groups' when 'meditation' then 'news' else 'dm' end,
      'École des Lumières', new.body,
      case new.kind when 'network' then '#/reseau' when 'mgroup' then '#/groupes' when 'meditation' then '#/meditations' when 'gift' then '#/dons' else '#/accueil' end, null);$a$,
  $b$case when new.kind in ('admin', 'admin_com', 'admin_gift', 'moderation') then 'admin' when new.kind = 'mgroup' then 'groups' when new.kind = 'meditation' then 'news' else 'dm' end,
      case when new.kind in ('admin', 'admin_com', 'admin_gift', 'moderation') then 'Administration' else 'École des Lumières' end, new.body,
      case new.kind when 'network' then '#/reseau' when 'mgroup' then '#/groupes' when 'meditation' then '#/meditations' when 'gift' then '#/dons'
        when 'admin' then '#/admin' when 'moderation' then '#/admin' when 'admin_com' then '#/commissions' when 'admin_gift' then '#/dons' else '#/accueil' end, null);$b$);
  if position('admin_com' in d) = 0 then raise exception 'trg_push: remplacement introuvable'; end if;
  execute d;
end $do$;

-- v11b : l'alerte « nouvelle inscription » part seulement une fois l'adresse e-mail confirmée
-- (private.signup_alert + déclencheur edl_admin_alert sur auth.users, appliqués via la migration v11b_signup_alert_after_confirm).

-- v11c : un inscrit en attente peut activer les notifications ; notification « welcome » quand il est validé (migration v11c_welcome_on_approval).
-- v11d : handle_new_user lit aussi le nom fourni par Google (migration v11d_google_names).
