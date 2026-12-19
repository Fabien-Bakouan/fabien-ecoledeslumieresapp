-- v27 : correctifs de l'audit de sécurité du 2026-12-19
begin;

-- 1. Commissions : on ne peut plus s'inscrire soi-même directement comme « sous-responsable »
drop policy if exists cm_insert on public.commission_members;
create policy cm_insert on public.commission_members for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and role = 'member' and public.is_approved());

-- 2. Fonctions SECURITY DEFINER : plus exécutables par les visiteurs non connectés (anon / PUBLIC)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trg
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
       and (has_function_privilege('anon', p.oid, 'EXECUTE'))
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.is_trg then
      execute format('revoke execute on function %s from authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- fonctions de trigger jamais appelables en direct
do $$
declare s text;
begin
  foreach s in array array['public.handle_new_user()','public.protect_profile()','public.log_donation_change()','public.release_tickets_on_revoke()','public.auto_flag_group()'] loop
    if to_regprocedure(s) is not null then execute format('revoke execute on function %s from public, anon, authenticated', s); end if;
  end loop;
  -- my_name_of : donnait le nom de n'importe quel membre ; utilisée seulement à l'intérieur d'autres fonctions
  if to_regprocedure('public.my_name_of(uuid)') is not null then revoke execute on function public.my_name_of(uuid) from public, anon, authenticated; end if;
end $$;

-- 3. Pièces jointes : refuser les chemins avec « .. » ou « // » (contournement du dossier)
create or replace function public.valid_attachments(att jsonb, prefix text)
 returns boolean language sql immutable set search_path = public
as $function$
  select att is not null and jsonb_typeof(att) = 'array' and jsonb_array_length(att) <= 3
     and not exists (select 1 from jsonb_array_elements(att) a
                      where left(coalesce(a->>'path',''), length(prefix)) <> prefix
                         or a->>'path' ~ '(^|/)\.\.(/|$)' or a->>'path' like '%//%')
$function$;

-- 4. Membre refusé ou remis en attente : plus d'accès aux messages privés ni à leurs fichiers
create or replace function public.can_use_chat_path(path text)
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
declare parts text[] := string_to_array(path, '/');
begin
  if array_length(parts, 1) < 3 then return false; end if;
  if path ~ '(^|/)\.\.(/|$)' then return false; end if;
  if public.has_perm('moderation') and exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = path) then return true; end if;
  if parts[1] = 'support' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.can_access_ticket(parts[2]::uuid); end if;
  if parts[1] = 'group' and parts[2] ~ '^[a-z0-9_-]{1,40}$' then return public.can_read_commission(parts[2]); end if;
  if parts[1] = 'mg' and parts[2] ~ '^[0-9a-f-]{36}$' then return public.is_mgroup_member(parts[2]::uuid); end if;
  if parts[1] = 'gift' and parts[2] ~ '^[0-9a-f-]{36}$' then return auth.uid()::text = parts[2] or public.has_perm('gifts'); end if;
  if parts[1] = 'dm' and parts[2] ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}$' then
    return public.is_approved() and (auth.uid()::text = split_part(parts[2], '_', 1) or auth.uid()::text = split_part(parts[2], '_', 2));
  end if;
  return false;
end $function$;

create or replace function public.get_conversation(other uuid)
 returns setof jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare both_on boolean := private.receipts_on(auth.uid()) and private.receipts_on(other);
begin
  if not public.is_approved() then return; end if;
  return query select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'reply', case when m.deleted_all then null else m.reply end, 'deleted', m.deleted_all, 'group_pinned', m.pinned_all and not m.deleted_all,
      'status', case when m.sender_id = auth.uid() then private.dm_status(m) end,
      'played', m.sender_id = auth.uid() and m.played_at is not null and both_on,
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false))
    from public.dm_messages m
   where ((m.sender_id = auth.uid() and m.recipient_id = other) or (m.sender_id = other and m.recipient_id = auth.uid() and m.delivered))
     and not (auth.uid() = any (m.hidden_for))
   order by m.created_at limit 500;
end $function$;

-- 5. Un administrateur ordinaire ne peut plus modifier le profil du Fondateur
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using  (id = (select auth.uid()) or (public.has_perm('members_edit') and (not is_super or public.is_super())))
  with check (id = (select auth.uid()) or (public.has_perm('members_edit') and (not is_super or public.is_super())));

-- 6. TRUNCATE / TRIGGER / REFERENCES inutiles pour les rôles du site (TRUNCATE ignore la RLS)
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- 7. search_path figé
do $$
begin
  if to_regprocedure('private.file_place(text, text)') is not null then alter function private.file_place(text, text) set search_path = public, private; end if;
  if to_regprocedure('private.kind_of_mime(text)') is not null then alter function private.kind_of_mime(text) set search_path = public; end if;
end $$;

-- 8. Photos de profil : images seulement, 5 Mo max
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp'], file_size_limit = 5242880 where id = 'avatars';

commit;
