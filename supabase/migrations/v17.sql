-- v17 : réactions emoji sur les messages (discussions privées, groupes, commissions)
create table if not exists public.message_reactions (
  kind text not null check (kind in ('dm', 'mgroup', 'group')),
  msg_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (kind, msg_id, user_id)
);
create index if not exists message_reactions_msg on public.message_reactions(kind, msg_id);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;

create or replace function private.can_see_message(p_kind text, p_mid uuid) returns boolean
 language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not public.is_approved() then return false; end if;
  if p_kind = 'dm' then
    return exists (select 1 from public.dm_messages m where m.id = p_mid and not m.deleted_all
      and (m.sender_id = auth.uid() or (m.recipient_id = auth.uid() and m.delivered)));
  elsif p_kind = 'mgroup' then
    return exists (select 1 from public.mgroup_messages m where m.id = p_mid and not m.deleted_all and public.is_mgroup_member(m.group_id));
  elsif p_kind = 'group' then
    return exists (select 1 from public.commission_messages m where m.id = p_mid and not m.deleted_all and public.can_read_commission(m.commission_id));
  end if;
  return false;
end $$;

create or replace function public.react_message(p_kind text, p_mid uuid, p_emoji text) returns void
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if not private.can_see_message(p_kind, p_mid) then raise exception 'Action non autorisée.'; end if;
  if p_emoji is null or p_emoji = '' then
    delete from public.message_reactions where kind = p_kind and msg_id = p_mid and user_id = auth.uid();
  else
    insert into public.message_reactions (kind, msg_id, user_id, emoji) values (p_kind, p_mid, auth.uid(), left(p_emoji, 16))
      on conflict (kind, msg_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

-- { "<id>": { "r": { "👍": 2 }, "mine": "👍", "who": [["👍","Prénom Nom"], …] } }
create or replace function public.get_message_reactions(p_kind text, p_ids uuid[]) returns jsonb
 language plpgsql stable security definer set search_path to 'public'
as $$
declare res jsonb := '{}'::jsonb; i uuid;
begin
  foreach i in array coalesce(p_ids[1:500], '{}') loop
    if exists (select 1 from public.message_reactions where kind = p_kind and msg_id = i) and private.can_see_message(p_kind, i) then
      res := res || jsonb_build_object(i::text, jsonb_build_object(
        'r', (select jsonb_object_agg(emoji, n) from (select emoji, count(*) n from public.message_reactions where kind = p_kind and msg_id = i group by emoji) t),
        'mine', (select emoji from public.message_reactions where kind = p_kind and msg_id = i and user_id = auth.uid()),
        'who', (select jsonb_agg(jsonb_build_array(r.emoji, case when r.user_id = auth.uid() then 'Toi' else trim(p.prenoms || ' ' || p.nom) end) order by r.created_at)
                  from public.message_reactions r join public.profiles p on p.id = r.user_id where r.kind = p_kind and r.msg_id = i)));
    end if;
  end loop;
  return res;
end $$;

revoke all on function private.can_see_message(text, uuid) from public, anon, authenticated;
revoke all on function public.react_message(text, uuid, text) from public, anon;
revoke all on function public.get_message_reactions(text, uuid[]) from public, anon;
grant execute on function public.react_message(text, uuid, text) to authenticated;
grant execute on function public.get_message_reactions(text, uuid[]) to authenticated;
