-- Espace utilisé (base + fichiers), visible par le Fondateur dans l'Administration.
create or replace function public.get_storage_usage() returns json
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not public.is_super() then raise exception 'Action non autorisée.'; end if;
  return json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'files_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'files_count', (select count(*) from storage.objects),
    'buckets', (select coalesce(json_object_agg(bucket_id, b), '{}'::json) from (
       select bucket_id, json_build_object('bytes', sum((metadata->>'size')::bigint), 'count', count(*)) b from storage.objects group by bucket_id) x),
    'members', (select count(*) from public.profiles where status = 'approved'));
end $$;
revoke all on function public.get_storage_usage() from public, anon;
grant execute on function public.get_storage_usage() to authenticated;
