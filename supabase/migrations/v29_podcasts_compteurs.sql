-- v29 : section Podcasts + compteurs de notifications fiables

create table if not exists public.podcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  host text not null default '',
  episode_on date,
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  link text,
  allow_download boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
alter table public.podcasts enable row level security;
drop policy if exists pod_read on public.podcasts;
create policy pod_read on public.podcasts for select using (public.is_approved());
drop policy if exists pod_write on public.podcasts;
create policy pod_write on public.podcasts for all using (public.has_perm('podcasts')) with check (public.has_perm('podcasts'));
drop trigger if exists activity_feed on public.podcasts;
create trigger activity_feed after insert on public.podcasts for each row execute function private.trg_activity();
drop trigger if exists push_notify on public.podcasts;
create trigger push_notify after insert on public.podcasts for each row execute function private.trg_push();
drop trigger if exists file_trash on public.podcasts;
create trigger file_trash after delete or update of attachments on public.podcasts for each row execute function private.trg_file_trash('content');

-- Nouveautés + notification « Nouveau podcast »
do $$ declare d text; n text;
begin
  d := pg_get_functiondef('private.trg_activity'::regproc);
  if position('podcasts' in d) = 0 then
    n := regexp_replace(d, $r$(elsif\s+TG_TABLE_NAME\s*=\s*'teachings'\s+then)$r$,
      $r$elsif TG_TABLE_NAME = 'podcasts' then
    k := 'podcast'; t := 'Nouveau podcast : ' || new.title; b := coalesce(new.host, ''); u := '#/podcasts/' || new.id;
  \1$r$);
    if n = d then raise exception 'trg_activity : modification non appliquée'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('private.trg_push'::regproc);
  if position('podcasts' in d) = 0 then
    n := regexp_replace(d, $r$(elsif\s+TG_TABLE_NAME\s*=\s*'teachings'\s+then)$r$,
      $r$elsif TG_TABLE_NAME = 'podcasts' then perform private.push_send(private.approved_ids(), 'news', 'Nouveau podcast', new.title, '#/podcasts/' || new.id, 'podcast');
  \1$r$);
    if n = d then raise exception 'trg_push : modification non appliquée'; end if;
    execute n;
  end if;
end $$;

-- Compteurs : inscriptions en attente comptées par la base (et non plus une seule fois au chargement),
-- assistance : le Fondateur ne compte que les demandes libres ou les siennes.
do $$ declare d text; n text;
begin
  d := pg_get_functiondef('public.get_counters'::regproc);
  n := regexp_replace(d, $r$where\s+t\.status\s*=\s*'open'\s+and\s+public\.can_staff_ticket\(t\.id\)$r$,
       $r$where t.status = 'open' and public.can_staff_ticket(t.id) and (t.assigned_to is null or t.assigned_to = me)$r$);
  if n = d then raise exception 'get_counters : assistance non modifiée'; end if;
  d := n;
  n := regexp_replace(d, $r$return\s+jsonb_build_object\(\s*'notifs',$r$,
       $r$return jsonb_build_object('pending_signups', case when public.has_perm('members_approve') then (select count(*) from public.profiles where status = 'pending') else 0 end, 'notifs',$r$);
  if n = d then raise exception 'get_counters : inscriptions non ajoutées'; end if;
  execute n;
end $$;

-- Ouvrir la page Notifications marque tout comme vu, côté base, d'un seul coup.
create or replace function public.mark_all_notices_seen()
returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.is_approved() then return; end if;
  update public.notifications set read_at = now() where user_id = me and read_at is null and kind <> 'moderation';
  insert into public.broadcast_reads (broadcast_id, user_id)
    select b.id, me from public.broadcasts b
    where (b.recipients is null or me = any (b.recipients)) and b.sender_id is distinct from me
    on conflict do nothing;
  perform public.mark_activity_seen();
end $$;
revoke execute on function public.mark_all_notices_seen() from anon;
