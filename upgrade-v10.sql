-- Nettoyage du stockage : quand un fichier n'est plus utilisé (message supprimé pour tous, annonce/notification/don supprimé
-- ou pièce jointe retirée), il est mis dans une corbeille, puis effacé chaque heure par la fonction Edge « cleanup-files ».
create table if not exists private.file_trash (
  bucket text not null,
  path text not null,
  queued_at timestamptz not null default now(),
  primary key (bucket, path)
);

create or replace function private.trg_file_trash() returns trigger
language plpgsql security definer set search_path = public, private as $$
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
end $$;

do $$ declare t text; b text; begin
  for t, b in select * from (values ('dm_messages','chat'),('commission_messages','chat'),('mgroup_messages','chat'),('support_messages','chat'),('gift_reports','chat'),
                                    ('announcements','content'),('broadcasts','content'),('daily_items','content'),('teachings','content'),('songs','content')) v(t, b) loop
    execute format('drop trigger if exists file_trash on public.%I', t);
    execute format('create trigger file_trash after update of attachments or delete on public.%I for each row execute function private.trg_file_trash(%L)', t, b);
  end loop;
end $$;

-- Lue par la fonction Edge (clé de service) : rend jusqu'à 500 fichiers et les retire de la corbeille.
create or replace function public.take_file_trash() returns json
language plpgsql security definer set search_path = public, private as $$
declare r json;
begin
  with d as (
    delete from private.file_trash where (bucket, path) in (select bucket, path from private.file_trash order by queued_at limit 500)
    returning bucket, path)
  select coalesce(json_agg(json_build_object('bucket', bucket, 'path', path)), '[]'::json) into r from d;
  return r;
end $$;
revoke all on function public.take_file_trash() from public, anon, authenticated;
grant execute on function public.take_file_trash() to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'edl-file-cleanup';
select cron.schedule('edl-file-cleanup', '17 * * * *', $c$
  select net.http_post(url := replace(fn_url, 'send-push', 'cleanup-files'), body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret), timeout_milliseconds := 20000)
  from private.push_config where id = 1 and exists (select 1 from private.file_trash)
$c$);
