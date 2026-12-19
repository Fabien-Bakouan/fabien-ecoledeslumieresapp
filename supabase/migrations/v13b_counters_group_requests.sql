do $do$
declare d text := pg_get_functiondef('public.get_counters'::regproc);
begin
  d := replace(d, $a$'gifts_new', case$a$, $b$'group_requests', case when public.has_perm('groups') then (select count(*) from public.mgroup_requests where status = 'pending') else 0 end,
    'gifts_new', case$b$);
  if position('group_requests' in d) = 0 then raise exception 'get_counters: remplacement introuvable'; end if;
  execute d;
end $do$;
