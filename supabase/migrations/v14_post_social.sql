-- v14 : réactions emoji et commentaires sous les posts.
create table if not exists public.post_reactions (
  item_id uuid not null references public.library_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '🙏', '🔥', '😂', '😮', '😢', '👎')),
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.library_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.post_comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists post_comments_item on public.post_comments(item_id, created_at);
create table if not exists public.comment_likes (
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (comment_id, user_id)
);
alter table public.post_reactions enable row level security;
alter table public.post_comments enable row level security;
alter table public.comment_likes enable row level security;
revoke all on public.post_reactions, public.post_comments, public.comment_likes from anon, authenticated;

create or replace function public.can_moderate_posts() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('moderation') or public.has_perm('documents');
$$;

create or replace function public.get_post_social(item_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_approved() then '{}'::jsonb else coalesce(jsonb_object_agg(i::text, jsonb_build_object(
    'reactions', coalesce((select jsonb_object_agg(emoji, n) from (select emoji, count(*) n from public.post_reactions where item_id = i group by emoji) t), '{}'::jsonb),
    'mine', (select emoji from public.post_reactions where item_id = i and user_id = auth.uid()),
    'comments', (select count(*) from public.post_comments where item_id = i))), '{}'::jsonb) end
  from unnest(item_ids[1:200]) i;
$$;

create or replace function public.react_post(p_item uuid, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if p_emoji is null or p_emoji = '' then delete from public.post_reactions where item_id = p_item and user_id = auth.uid(); return; end if;
  insert into public.post_reactions (item_id, user_id, emoji) values (p_item, auth.uid(), p_emoji)
    on conflict (item_id, user_id) do update set emoji = excluded.emoji, created_at = now();
end $$;

create or replace function public.get_post_comments(p_item uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_approved() then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at, 'edited_at', c.edited_at,
    'user_id', c.user_id, 'mine', c.user_id = auth.uid(),
    'author', jsonb_build_object('id', p.id, 'nom', p.nom, 'prenoms', p.prenoms, 'photo_path', p.photo_path),
    'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
    'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
  ) order by c.created_at), '[]'::jsonb) end
  from public.post_comments c join public.profiles p on p.id = c.user_id where c.item_id = p_item;
$$;

create or replace function public.add_post_comment(p_item uuid, p_body text, p_parent uuid default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare cid uuid; par public.post_comments; t text;
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Écris ton commentaire.'; end if;
  if p_parent is not null then
    select * into par from public.post_comments where id = p_parent and item_id = p_item;
    if par.id is null then raise exception 'Commentaire introuvable.'; end if;
    if par.parent_id is not null then p_parent := par.parent_id; end if; -- une seule profondeur de réponses
  end if;
  if (select count(*) from public.post_comments where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 8 then raise exception 'Doucement : attends un peu avant de commenter encore.'; end if;
  insert into public.post_comments (item_id, user_id, parent_id, body) values (p_item, auth.uid(), p_parent, left(trim(p_body), 2000)) returning id into cid;
  if par.id is not null and par.user_id <> auth.uid() then
    select title into t from public.library_items where id = p_item;
    insert into public.notifications (user_id, kind, body) values (par.user_id, 'post', left(private.pname(auth.uid()) || ' a répondu à ton commentaire sur « ' || coalesce(t, 'un post') || ' ».', 300));
  end if;
  return cid;
end $$;

create or replace function public.edit_post_comment(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'Écris ton commentaire.'; end if;
  update public.post_comments set body = left(trim(p_body), 2000), edited_at = now() where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Tu ne peux modifier que tes propres commentaires.'; end if;
end $$;

create or replace function public.delete_post_comment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.post_comments where id = p_id and (user_id = auth.uid() or public.can_moderate_posts());
  if not found then raise exception 'Action non autorisée.'; end if;
end $$;

create or replace function public.like_comment(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'action non autorisée'; end if;
  if p_on then insert into public.comment_likes (comment_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  else delete from public.comment_likes where comment_id = p_id and user_id = auth.uid(); end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['can_moderate_posts()', 'get_post_social(uuid[])', 'react_post(uuid, text)', 'get_post_comments(uuid)', 'add_post_comment(uuid, text, uuid)', 'edit_post_comment(uuid, text)', 'delete_post_comment(uuid)', 'like_comment(uuid, boolean)'] loop
    execute format('revoke execute on function public.%s from anon, public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
