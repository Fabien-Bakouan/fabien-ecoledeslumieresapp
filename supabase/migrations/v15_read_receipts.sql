-- Confirmations de réception / lecture / écoute dans les discussions privées
alter table public.dm_messages add column if not exists received_at timestamptz, add column if not exists played_at timestamptz;
alter table public.profiles add column if not exists read_receipts boolean not null default true;

create or replace function private.receipts_on(uid uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $$ select coalesce((select read_receipts from public.profiles where id = uid), true) $$;

-- état d'un message envoyé : sent / received / read (lu affiché seulement si les deux ont gardé la confirmation de lecture)
create or replace function private.dm_status(m public.dm_messages) returns text
 language sql stable security definer set search_path to 'public'
as $$
  select case
    when not m.delivered then 'sent'
    when m.read_at is not null and private.receipts_on(m.sender_id) and private.receipts_on(m.recipient_id) then 'read'
    when m.received_at is not null or m.read_at is not null then 'received'
    else 'sent' end
$$;

create or replace function public.get_conversation(other uuid)
 returns setof jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare both_on boolean := private.receipts_on(auth.uid()) and private.receipts_on(other);
begin
  return query select jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'attachments', m.attachments,
      'created_at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_all, 'group_pinned', m.pinned_all and not m.deleted_all,
      'status', case when m.sender_id = auth.uid() then private.dm_status(m) end,
      'played', m.sender_id = auth.uid() and m.played_at is not null and both_on,
      'pinned', coalesce((select um.pinned from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false),
      'starred', coalesce((select um.starred from public.user_marks um where um.user_id = auth.uid() and um.kind = 'dm' and um.ref_id = m.id), false))
    from public.dm_messages m
   where ((m.sender_id = auth.uid() and m.recipient_id = other) or (m.sender_id = other and m.recipient_id = auth.uid() and m.delivered))
     and not (auth.uid() = any (m.hidden_for))
   order by m.created_at limit 500;
end $function$;

create or replace function public.get_network()
 returns setof jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not public.is_approved() then return; end if;
  return query
  with others as (
    select case when user_a = auth.uid() then user_b else user_a end as oid from public.network_pairs where user_a = auth.uid() or user_b = auth.uid()
    union select case when sender_id = auth.uid() then recipient_id else sender_id end from public.dm_messages
      where sender_id = auth.uid() or (recipient_id = auth.uid() and delivered)
  )
  select jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms,
      'photo_path', case when public.can_see(p.visibility, 'photo', p.id) then p.photo_path end,
      'state', public.net_state(p.id),
      'unread', (select count(*) from public.dm_messages m where m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered and m.read_at is null),
      'last_at', l.created_at,
      'last_mine', l.sender_id = auth.uid(),
      'last_status', case when l.sender_id = auth.uid() then private.dm_status(l) end,
      'last_body', case when l.deleted_all then 'Message supprimé' else left(l.body, 90) end,
      'last_att', case when l.deleted_all then null else (select jsonb_build_object('mime', a->>'mime', 'name', a->>'name', 'dur', a->'dur') from jsonb_array_elements(l.attachments) a limit 1) end)
  from others o join public.profiles p on p.id = o.oid
  left join lateral (select m.* from public.dm_messages m
     where ((m.sender_id = auth.uid() and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered))
       and not (auth.uid() = any (m.hidden_for))
     order by m.created_at desc limit 1) l on true
  where p.status = 'approved';
end $function$;

-- le destinataire est connecté : ses messages sont « reçus » (deux coches grises)
create or replace function public.mark_dm_received() returns void
 language sql security definer set search_path to 'public'
as $$ update public.dm_messages set received_at = now() where recipient_id = auth.uid() and delivered and received_at is null $$;

create or replace function public.mark_dm_read(other uuid) returns void
 language sql security definer set search_path to 'public'
as $$ update public.dm_messages set read_at = now(), received_at = coalesce(received_at, now())
       where sender_id = other and recipient_id = auth.uid() and delivered and read_at is null $$;

create or replace function public.mark_dm_played(mid uuid) returns void
 language sql security definer set search_path to 'public'
as $$ update public.dm_messages set played_at = now(), read_at = coalesce(read_at, now()), received_at = coalesce(received_at, now())
       where id = mid and recipient_id = auth.uid() and delivered and played_at is null $$;

create or replace function public.set_read_receipts(p_on boolean) returns void
 language sql security definer set search_path to 'public'
as $$ update public.profiles set read_receipts = coalesce(p_on, true) where id = auth.uid() $$;

revoke all on function private.receipts_on(uuid) from public, anon, authenticated;
revoke all on function private.dm_status(public.dm_messages) from public, anon, authenticated;
revoke all on function public.mark_dm_received() from public, anon;
revoke all on function public.mark_dm_played(uuid) from public, anon;
revoke all on function public.set_read_receipts(boolean) from public, anon;
grant execute on function public.mark_dm_received() to authenticated;
grant execute on function public.mark_dm_played(uuid) to authenticated;
grant execute on function public.set_read_receipts(boolean) to authenticated;
