-- v23 : « Libérer de l'espace » (Fondateur seulement).
-- Liste des plus gros fichiers, suppression d'un fichier ou d'une sélection, nettoyage par ancienneté.
-- Vie privée : pour les fichiers des discussions (privées, groupes, commissions, assistance, dons),
-- le Fondateur ne voit que le type, la taille, la date et le lieu (« Discussion privée »…), jamais
-- les noms, le texte ni le chemin du fichier. Il les désigne par un identifiant opaque (id de storage.objects).
-- Supprimer = le message reste, sa pièce jointe devient { expired: true } ; le déclencheur file_trash
-- met le fichier à la corbeille et la fonction cleanup-files l'efface du stockage dans l'heure.

create or replace function private.file_place(b text, p text)
returns jsonb language sql immutable as $$
  select case
    when b = 'chat' and p like 'dm/%' then jsonb_build_object('place', 'Discussion privée', 'private', true)
    when b = 'chat' and p like 'mg/%' then jsonb_build_object('place', 'Groupe', 'private', true)
    when b = 'chat' and p like 'group/%' then jsonb_build_object('place', 'Commission', 'private', true)
    when b = 'chat' and p like 'support/%' then jsonb_build_object('place', 'Assistance', 'private', true)
    when b = 'chat' and p like 'gift/%' then jsonb_build_object('place', 'Don signalé', 'private', true)
    when b = 'chat' then jsonb_build_object('place', 'Discussion', 'private', true)
    when b = 'content' and p like 'ann/%' then jsonb_build_object('place', 'Annonce', 'private', false)
    when b = 'content' and p like 'notif/%' then jsonb_build_object('place', 'Notification', 'private', false)
    when b = 'content' and p like 'teach/%' then jsonb_build_object('place', 'Enseignement', 'private', false)
    when b = 'content' and p like 'song/%' then jsonb_build_object('place', 'Louange', 'private', false)
    when b = 'content' then jsonb_build_object('place', 'Contenu de l''École', 'private', false)
    when b = 'library' then jsonb_build_object('place', 'Bibliothèque', 'private', false)
    else jsonb_build_object('place', 'Autre', 'private', true) end
$$;

create or replace function private.kind_of_mime(m text)
returns text language sql immutable as $$
  select case when m like 'audio/%' then 'audio' when m like 'video/%' then 'video' when m like 'image/%' then 'image' else 'doc' end
$$;

-- Plus gros fichiers (hors photos de profil et visuels du site)
create or replace function public.get_big_files(p_limit int default 50, p_older_days int default 0, p_kind text default null)
returns setof jsonb language plpgsql stable security definer set search_path to 'public', 'storage', 'private' as $$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  return query
  select jsonb_build_object(
      'id', o.id, 'size', (o.metadata->>'size')::bigint, 'created_at', o.created_at,
      'kind', private.kind_of_mime(o.metadata->>'mimetype'),
      'place', pl->>'place', 'private', (pl->>'private')::boolean,
      'bucket', case when (pl->>'private')::boolean then null else o.bucket_id end,
      'path', case when (pl->>'private')::boolean then null else o.name end,
      'title', case when o.bucket_id = 'library' then (select li.title from public.library_items li where li.storage_path = o.name limit 1) end,
      'reported', exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = o.name))
  from storage.objects o
  cross join lateral private.file_place(o.bucket_id, o.name) pl
  where o.bucket_id in ('chat', 'content', 'library')
    and o.created_at < now() - make_interval(days => greatest(coalesce(p_older_days, 0), 0))
    and (p_kind is null or private.kind_of_mime(o.metadata->>'mimetype') = p_kind)
    and not exists (select 1 from private.file_trash t where t.bucket = o.bucket_id and t.path = o.name)
  order by (o.metadata->>'size')::bigint desc nulls last
  limit least(greatest(coalesce(p_limit, 50), 1), 300);
end $$;

-- Remplace la pièce jointe <p> par { expired: true } dans toutes les lignes d'une table qui la citent.
create or replace function private.expire_attachment(tbl text, p text)
returns int language plpgsql security definer set search_path to 'public', 'private' as $$
declare n int;
begin
  execute format($f$
    update public.%I set attachments = (
      select coalesce(jsonb_agg(case when e->>'path' = $1
        then jsonb_build_object('name', e->'name', 'mime', e->'mime', 'size', e->'size', 'dur', e->'dur', 'expired', true)
        else e end), '[]'::jsonb)
      from jsonb_array_elements(attachments) e)
    where attachments @> jsonb_build_array(jsonb_build_object('path', $1))$f$, tbl) using p;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.delete_files(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path to 'public', 'storage', 'private' as $$
declare o record; done int := 0; freed bigint := 0; kept int := 0; t text;
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  for o in select id, bucket_id, name, (metadata->>'size')::bigint sz from storage.objects
            where id = any(p_ids) and bucket_id in ('chat', 'content', 'library') loop
    -- les fichiers cités dans un signalement sont gardés (preuves)
    if exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = o.name) then kept := kept + 1; continue; end if;
    if o.bucket_id = 'chat' then
      foreach t in array array['dm_messages', 'mgroup_messages', 'commission_messages', 'support_messages', 'gift_reports'] loop
        perform private.expire_attachment(t, o.name);
      end loop;
    elsif o.bucket_id = 'content' then
      foreach t in array array['announcements', 'broadcasts', 'daily_items', 'songs', 'teachings'] loop
        perform private.expire_attachment(t, o.name);
      end loop;
    elsif o.bucket_id = 'library' then
      delete from public.library_items where storage_path = o.name;
    end if;
    insert into private.file_trash (bucket, path) values (o.bucket_id, o.name) on conflict do nothing;
    done := done + 1; freed := freed + coalesce(o.sz, 0);
  end loop;
  return jsonb_build_object('deleted', done, 'bytes', freed, 'kept', kept);
end $$;

-- Nettoyage par ancienneté, uniquement pour les fichiers des discussions.
-- p_dry = true : compte seulement (pour l'aperçu avant confirmation).
create or replace function public.clean_old_files(p_days int, p_kinds text[], p_dry boolean default true)
returns jsonb language plpgsql security definer set search_path to 'public', 'storage', 'private' as $$
declare ids uuid[]; n int; b bigint;
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  if coalesce(p_days, 0) < 30 then raise exception 'Choisis au moins 30 jours.'; end if;
  select coalesce(array_agg(o.id), '{}'), count(*), coalesce(sum((o.metadata->>'size')::bigint), 0) into ids, n, b
    from storage.objects o
   where o.bucket_id = 'chat' and o.created_at < now() - make_interval(days => p_days)
     and private.kind_of_mime(o.metadata->>'mimetype') = any(coalesce(p_kinds, array['audio', 'video']))
     and not exists (select 1 from private.file_trash t where t.bucket = o.bucket_id and t.path = o.name)
     and not exists (select 1 from public.reports r, jsonb_array_elements(r.attachments) x where x->>'path' = o.name);
  if p_dry then return jsonb_build_object('count', n, 'bytes', b); end if;
  return public.delete_files(ids);
end $$;

revoke all on function private.file_place(text, text) from public, anon, authenticated;
revoke all on function private.kind_of_mime(text) from public, anon, authenticated;
revoke all on function private.expire_attachment(text, text) from public, anon, authenticated;
revoke all on function public.get_big_files(int, int, text) from public, anon;
revoke all on function public.delete_files(uuid[]) from public, anon;
revoke all on function public.clean_old_files(int, text[], boolean) from public, anon;
grant execute on function public.get_big_files(int, int, text) to authenticated;
grant execute on function public.delete_files(uuid[]) to authenticated;
grant execute on function public.clean_old_files(int, text[], boolean) to authenticated;
