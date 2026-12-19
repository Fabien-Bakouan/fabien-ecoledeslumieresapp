-- v28 : réunions réservées à certaines personnes (membres, commissions, groupes)
--       + rappels 30 / 15 / 5 minutes avant et au début, désactivables par chaque membre.

alter table public.meetings add column if not exists audience text not null default 'all';
do $$ begin
  alter table public.meetings add constraint meetings_audience_chk check (audience in ('all', 'custom'));
exception when duplicate_object then null; end $$;

create table if not exists public.meeting_access (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (meeting_id, user_id));
create table if not exists public.meeting_groups (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  kind text not null check (kind in ('commission', 'mgroup')),
  ref text not null,
  primary key (meeting_id, kind, ref));
alter table public.meeting_access enable row level security;
alter table public.meeting_groups enable row level security;
-- Aucun accès direct : tout passe par les fonctions ci-dessous.

-- Liste des personnes invitées à une réunion (toutes les personnes validées si « tous »).
create or replace function private.meeting_audience(mid uuid)
returns uuid[] language sql stable security definer set search_path to 'public', 'private' as $$
  select case when (select audience from public.meetings where id = mid) = 'all' then private.approved_ids()
  else (select array_agg(distinct u) from (
      select a.user_id u from public.meeting_access a where a.meeting_id = mid
      union select cm.user_id from public.meeting_groups g join public.commission_members cm on g.kind = 'commission' and cm.commission_id = g.ref and cm.status = 'approved' where g.meeting_id = mid
      union select c.leader_id from public.meeting_groups g join public.commissions c on g.kind = 'commission' and c.id = g.ref where g.meeting_id = mid and c.leader_id is not null
      union select mm.user_id from public.meeting_groups g join public.mgroup_members mm on g.kind = 'mgroup' and mm.group_id::text = g.ref and mm.status = 'joined' where g.meeting_id = mid
    ) s join public.profiles p on p.id = s.u and p.status = 'approved') end
$$;

create or replace function public.can_see_meeting(mid uuid)
returns boolean language sql stable security definer set search_path to 'public', 'private' as $$
  select public.is_approved() and (
    public.has_perm('meetings')
    or (select audience from public.meetings where id = mid) = 'all'
    or exists (select 1 from public.meeting_access a where a.meeting_id = mid and a.user_id = auth.uid())
    or exists (select 1 from public.meeting_groups g where g.meeting_id = mid and (
         (g.kind = 'commission' and (exists (select 1 from public.commission_members cm where cm.commission_id = g.ref and cm.user_id = auth.uid() and cm.status = 'approved')
                                     or exists (select 1 from public.commissions c where c.id = g.ref and c.leader_id = auth.uid())))
      or (g.kind = 'mgroup' and exists (select 1 from public.mgroup_members mm where mm.group_id::text = g.ref and mm.user_id = auth.uid() and mm.status = 'joined')))))
$$;

drop policy if exists meet_read on public.meetings;
create policy meet_read on public.meetings for select using (public.can_see_meeting(id));

-- Groupes proposés dans le formulaire (commissions + groupes), pour qui programme les réunions.
create or replace function public.list_audience_groups()
returns setof jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.has_perm('meetings') then return; end if;
  return query
    select jsonb_build_object('kind', 'commission', 'ref', c.id, 'name', c.name,
      'members', (select count(*) from public.commission_members m where m.commission_id = c.id and m.status = 'approved')) from public.commissions c
    union all
    select jsonb_build_object('kind', 'mgroup', 'ref', g.id::text, 'name', g.name,
      'members', (select count(*) from public.mgroup_members m where m.group_id = g.id and m.status = 'joined')) from public.mgroups g;
end $$;

create or replace function public.get_meeting_audience(mid uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.has_perm('meetings') then return null; end if;
  return jsonb_build_object(
    'audience', (select audience from public.meetings where id = mid),
    'users', coalesce((select jsonb_agg(user_id) from public.meeting_access where meeting_id = mid), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref)) from public.meeting_groups where meeting_id = mid), '[]'::jsonb));
end $$;

-- Enregistre qui voit la réunion. p_notify : prévenir les invités (nouvelle réunion réservée).
create or replace function public.set_meeting_audience(mid uuid, p_audience text, p_users uuid[], p_groups jsonb, p_notify boolean default false)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare m public.meetings;
begin
  if not public.has_perm('meetings') then raise exception 'Action non autorisée.'; end if;
  if p_audience not in ('all', 'custom') then raise exception 'Choix invalide.'; end if;
  if p_audience = 'custom' and coalesce(array_length(p_users, 1), 0) = 0 and jsonb_array_length(coalesce(p_groups, '[]')) = 0 then
    raise exception 'Choisis au moins une personne ou un groupe.'; end if;
  delete from public.meeting_access where meeting_id = mid;
  delete from public.meeting_groups where meeting_id = mid;
  if p_audience = 'custom' then
    insert into public.meeting_access (meeting_id, user_id)
      select mid, u from unnest(coalesce(p_users, '{}')) u join public.profiles p on p.id = u and p.status = 'approved' on conflict do nothing;
    insert into public.meeting_groups (meeting_id, kind, ref)
      select mid, x->>'kind', x->>'ref' from jsonb_array_elements(coalesce(p_groups, '[]')) x
      where x->>'kind' in ('commission', 'mgroup') on conflict do nothing;
  end if;
  update public.meetings set audience = p_audience where id = mid returning * into m;
  if p_notify and p_audience = 'custom' and m.id is not null then
    perform private.push_send(private.meeting_audience(mid), 'meetings', 'Nouvelle réunion programmée',
      coalesce(nullif(m.title, ''), 'Réunion') || ' · ' || to_char(m.starts_at at time zone 'Africa/Ouagadougou', 'DD/MM à HH24"h"MI') || ' (GMT)', '#/reunions', 'meet-' || m.id);
  end if;
end $$;
revoke execute on function public.set_meeting_audience(uuid, text, uuid[], jsonb, boolean) from anon;
revoke execute on function public.get_meeting_audience(uuid) from anon;
revoke execute on function public.list_audience_groups() from anon;

-- Une réunion réservée n'est ni annoncée à tous ni affichée dans le fil « Nouveautés ».
do $$ declare d text; n text;
begin
  d := pg_get_functiondef('private.trg_push'::regproc);
  n := regexp_replace(d, $r$(elsif\s+TG_TABLE_NAME\s*=\s*'meetings'\s+then)(\s+perform\s+private\.push_send\(private\.approved_ids\(\),\s*'meetings'.*?'meet-'\s*\|\|\s*new\.id\);)$r$,
       $r$\1 if new.audience = 'all' then \2 end if;$r$, 's');
  if n = d then raise exception 'trg_push : modification non appliquée'; end if;
  execute n;
  d := pg_get_functiondef('private.trg_activity'::regproc);
  n := regexp_replace(d, $r$(elsif\s+TG_TABLE_NAME\s*=\s*'meetings'\s+then)$r$, $r$\1 if new.audience <> 'all' then return null; end if;$r$);
  if n = d then raise exception 'trg_activity : modification non appliquée'; end if;
  execute n;
end $$;

-- Préférences : chaque rappel peut être coupé.
alter table public.push_prefs add column if not exists rem_30 boolean not null default true;
alter table public.push_prefs add column if not exists rem_15 boolean not null default true;
alter table public.push_prefs add column if not exists rem_5 boolean not null default true;
alter table public.push_prefs add column if not exists rem_start boolean not null default true;

create or replace function public.get_push_prefs()
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object('dm', coalesce(p.dm, true), 'groups', coalesce(p.groups, true), 'news', coalesce(p.news, true), 'meetings', coalesce(p.meetings, true),
    'rem_30', coalesce(p.rem_30, true), 'rem_15', coalesce(p.rem_15, true), 'rem_5', coalesce(p.rem_5, true), 'rem_start', coalesce(p.rem_start, true),
    'devices', (select count(*) from public.push_subscriptions s where s.user_id = auth.uid()))
  from (select 1) x left join public.push_prefs p on p.user_id = auth.uid();
$$;

create or replace function public.set_push_prefs(p jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Action non autorisée.'; end if;
  insert into public.push_prefs (user_id, dm, groups, news, meetings, rem_30, rem_15, rem_5, rem_start)
  values (auth.uid(), coalesce((p->>'dm')::boolean, true), coalesce((p->>'groups')::boolean, true), coalesce((p->>'news')::boolean, true), coalesce((p->>'meetings')::boolean, true),
    coalesce((p->>'rem_30')::boolean, true), coalesce((p->>'rem_15')::boolean, true), coalesce((p->>'rem_5')::boolean, true), coalesce((p->>'rem_start')::boolean, true))
  on conflict (user_id) do update set dm = excluded.dm, groups = excluded.groups, news = excluded.news, meetings = excluded.meetings,
    rem_30 = excluded.rem_30, rem_15 = excluded.rem_15, rem_5 = excluded.rem_5, rem_start = excluded.rem_start;
end $$;

-- Garde seulement les personnes qui veulent ce rappel-là.
create or replace function private.rem_filter(uids uuid[], stage text)
returns uuid[] language sql stable security definer set search_path to 'public', 'private' as $$
  select array_agg(u) from unnest(uids) u left join public.push_prefs p on p.user_id = u
  where case stage when '30' then coalesce(p.rem_30, true) when '15' then coalesce(p.rem_15, true) when '5' then coalesce(p.rem_5, true) else coalesce(p.rem_start, true) end
$$;

-- Rappels : 30, 15 et 5 minutes avant, puis au début. Le cron passe chaque minute.
create or replace function private.meeting_reminders()
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
declare m record; ws timestamptz; d date := (now() at time zone 'Africa/Ouagadougou')::date; st text; ttl text; body text; nm text; uids uuid[];
begin
  delete from private.push_reminders where sent_at < now() - interval '3 days';
  for m in select * from public.meetings where starts_at > now() - interval '10 minutes' and starts_at <= now() + interval '30 minutes' loop
    st := case when m.starts_at <= now() then 's' when m.starts_at <= now() + interval '5 minutes' then '5'
               when m.starts_at <= now() + interval '15 minutes' then '15' else '30' end;
    insert into private.push_reminders values (st || '-' || m.id) on conflict do nothing;
    if found then
      nm := coalesce(nullif(m.title, ''), 'Réunion');
      if st = 's' then ttl := 'La réunion commence'; body := nm || ' : rejoins-nous maintenant 🙏';
      else ttl := 'Rappel : réunion dans ' || st || ' minutes'; body := nm || ' · ' || to_char(m.starts_at at time zone 'Africa/Ouagadougou', 'HH24"h"MI') || ' (GMT)'; end if;
      uids := private.rem_filter(private.meeting_audience(m.id), st);
      perform private.push_send(uids, 'meetings', ttl, body, '#/reunions', 'meet-' || m.id);
    end if;
  end loop;
  if extract(dow from d) = 6 then
    ws := (d + time '21:00') at time zone 'Africa/Ouagadougou';
    if now() between ws - interval '30 minutes' and ws + interval '10 minutes' then
      st := case when now() >= ws then 's' when now() >= ws - interval '5 minutes' then '5' when now() >= ws - interval '15 minutes' then '15' else '30' end;
      insert into private.push_reminders values ('w' || st || '-' || d) on conflict do nothing;
      if found then
        if st = 's' then ttl := 'La réunion du samedi commence'; body := 'Rejoins-nous maintenant sur Google Meet 🙏';
        else ttl := 'Rappel : réunion du samedi dans ' || st || ' minutes'; body := 'Rendez-vous à 21 h (GMT) sur Google Meet'; end if;
        perform private.push_send(private.rem_filter(private.approved_ids(), st), 'meetings', ttl, body, '#/accueil', 'weekly');
      end if;
    end if;
  end if;
end $$;

select cron.alter_job((select jobid from cron.job where jobname = 'edl-reminders'), schedule := '* * * * *');
