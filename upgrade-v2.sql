-- Mise à jour v2 (refonte) : à lancer une seule fois dans Supabase › SQL Editor.
-- Sans danger : n'efface rien, ajoute seulement des informations aux réponses existantes.

-- 1) Pièces jointes des discussions : 50 Mo par fichier (au lieu de 25).
update storage.buckets set file_size_limit = 52428800 where id = 'chat';

-- 2) Liste des discussions : aperçu du dernier message (texte ou « Photo », « Note vocale »…).
create or replace function public.get_network() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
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
      'last_body', case when l.deleted_all then 'Message supprimé' else left(l.body, 90) end,
      'last_att', case when l.deleted_all then null else (select jsonb_build_object('mime', a->>'mime', 'name', a->>'name', 'dur', a->'dur') from jsonb_array_elements(l.attachments) a limit 1) end)
  from others o join public.profiles p on p.id = o.oid
  left join lateral (select m.* from public.dm_messages m
     where ((m.sender_id = auth.uid() and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = auth.uid() and m.delivered))
       and not (auth.uid() = any (m.hidden_for))
     order by m.created_at desc limit 1) l on true
  where p.status = 'approved';
end $$;

-- 3) Favoris : la première pièce jointe, pour montrer la photo ou le type (« Note vocale »…).
create or replace function public.get_marked_messages() returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved() then return; end if;
  return query
  select jsonb_build_object('kind','dm','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'other_id', case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end,
      'label', (select trim(p.prenoms || ' ' || p.nom) from public.profiles p where p.id = case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end))
    from public.user_marks u join public.dm_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'dm' and not m.deleted_all and not (auth.uid() = any (m.hidden_for))
     and (m.sender_id = auth.uid() or (m.recipient_id = auth.uid() and m.delivered))
  union all
  select jsonb_build_object('kind','group','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'cid', m.commission_id, 'label', (select c.name from public.commissions c where c.id = m.commission_id))
    from public.user_marks u join public.commission_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'group' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_read_commission(m.commission_id)
  union all
  select jsonb_build_object('kind','support','id',m.id,'body',m.body,'n_att',jsonb_array_length(m.attachments),'att',m.attachments->0,'created_at',m.created_at,'pinned',u.pinned,'starred',u.starred,
      'tid', m.ticket_id, 'label', (select t.subject from public.support_tickets t where t.id = m.ticket_id),
      'member_side', exists (select 1 from public.support_tickets t where t.id = m.ticket_id and t.member_id = auth.uid()))
    from public.user_marks u join public.support_messages m on m.id = u.ref_id
   where u.user_id = auth.uid() and u.kind = 'support' and not m.deleted_all and not (auth.uid() = any (m.hidden_for)) and public.can_access_ticket(m.ticket_id);
end $$;
