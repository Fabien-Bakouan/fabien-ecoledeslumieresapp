-- Dons déclarés : le donateur prévient l'École (texte, photo, capture, PDF…), l'administration confirme et remercie.
create table if not exists public.gift_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'money' check (kind in ('money', 'other')),
  amount text not null default '' check (char_length(amount) <= 80),
  method text not null default '' check (char_length(method) <= 120),
  note text not null default '' check (char_length(note) <= 3000),
  attachments jsonb not null default '[]'::jsonb,
  status text not null default 'new' check (status in ('new', 'confirmed')),
  reply text not null default '' check (char_length(reply) <= 2000),
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists gift_reports_created on public.gift_reports (created_at desc);
alter table public.gift_reports enable row level security;   -- aucune politique : tout passe par les fonctions

-- Fichiers joints : stockage « chat », dossier gift/<id du membre>/…
create or replace function public.can_use_chat_path(path text)
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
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

create or replace function public.report_gift(p_kind text, p_amount text, p_method text, p_note text, p_attachments jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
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
end $$;

create or replace function public.get_gift_reports() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select g.*, p.nom, p.prenoms, p.photo_path, (g.user_id = auth.uid()) as mine,
           (select trim(coalesce(c.prenoms, '') || ' ' || coalesce(c.nom, '')) from public.profiles c where c.id = g.confirmed_by) as confirmed_by_name
    from public.gift_reports g join public.profiles p on p.id = g.user_id
    where g.user_id = auth.uid() or public.has_perm('gifts')
    order by g.created_at desc limit 200) x;
$$;

create or replace function public.confirm_gift(p_id uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare g public.gift_reports; msg text;
begin
  if not public.has_perm('gifts') then raise exception 'Action non autorisée.'; end if;
  select * into g from public.gift_reports where id = p_id;
  if g.id is null then raise exception 'Don introuvable'; end if;
  msg := coalesce(nullif(trim(p_reply), ''), 'Nous avons bien reçu ton don. Merci de tout cœur ! Que Dieu te bénisse abondamment 🙏');
  update public.gift_reports set status = 'confirmed', reply = left(msg, 2000), confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;
  insert into public.notifications (user_id, kind, body) values (g.user_id, 'gift', left('Soutenir l''œuvre : ' || msg, 1000));
end $$;

create or replace function public.delete_gift_report(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.gift_reports where id = p_id and ((user_id = auth.uid() and status = 'new') or public.has_perm('gifts'));
end $$;

grant execute on function public.report_gift(text, text, text, text, jsonb), public.get_gift_reports(), public.confirm_gift(uuid, text), public.delete_gift_report(uuid) to authenticated;

-- Notification « gift » : la notification du téléphone ouvre la page des dons.
do $$ begin
  execute replace(pg_get_functiondef('private.trg_push'::regproc), 'when ''meditation'' then ''#/meditations'' else', 'when ''meditation'' then ''#/meditations'' when ''gift'' then ''#/dons'' else');
end $$;

-- Compteur des dons à vérifier (pour les administrateurs ayant le droit « gifts »).
do $$ begin
  execute replace(pg_get_functiondef('public.get_counters'::regproc), '''reports'', case', '''gifts_new'', case when public.has_perm(''gifts'') then (select count(*) from public.gift_reports where status = ''new'') else 0 end,
    ''reports'', case');
end $$;

-- Discussions : épingle « pour nous deux » en privé ; modération élargie dans les groupes de membres.
alter table public.dm_messages add column if not exists pinned_all boolean not null default false;
-- (fonctions pin_dm_message, get_conversation avec group_pinned, can_moderate_mgroup, pin_mgroup_message
--  et delete_message mises à jour par la migration v8b_chat_pins_deletes appliquée sur Supabase)
