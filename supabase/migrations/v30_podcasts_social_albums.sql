-- v30 : réactions et commentaires sous les podcasts (mêmes tables que les posts),
--       et jusqu'à 10 fichiers par message (albums photo/vidéo façon WhatsApp).
alter table public.post_reactions drop constraint if exists post_reactions_item_id_fkey;
alter table public.post_comments drop constraint if exists post_comments_item_id_fkey;

-- L'élément commenté doit exister : un post (library_items) ou un podcast.
create or replace function private.trg_social_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.library_items where id = new.item_id) and not exists (select 1 from public.podcasts where id = new.item_id) then
    raise exception 'Publication introuvable.';
  end if;
  return new;
end $$;
drop trigger if exists social_item_check on public.post_reactions;
create trigger social_item_check before insert or update of item_id on public.post_reactions for each row execute function private.trg_social_item();
drop trigger if exists social_item_check on public.post_comments;
create trigger social_item_check before insert or update of item_id on public.post_comments for each row execute function private.trg_social_item();

-- Suppression d'un post ou d'un podcast : ses réactions et commentaires partent avec.
create or replace function private.trg_social_cleanup() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.post_reactions where item_id = old.id;
  delete from public.post_comments where item_id = old.id;
  return old;
end $$;
drop trigger if exists social_cleanup on public.library_items;
create trigger social_cleanup after delete on public.library_items for each row execute function private.trg_social_cleanup();
drop trigger if exists social_cleanup on public.podcasts;
create trigger social_cleanup after delete on public.podcasts for each row execute function private.trg_social_cleanup();

-- Notification de réponse : le titre vient du post ou du podcast.
do $$ declare d text; n text; begin
  select pg_get_functiondef('public.add_post_comment(uuid, text, uuid)'::regprocedure) into d;
  n := replace(d, 'select title into t from public.library_items where id = p_item;',
    'select coalesce((select title from public.library_items where id = p_item), (select title from public.podcasts where id = p_item)) into t;');
  if n = d then raise exception 'add_post_comment : modification non appliquée'; end if;
  execute n;
end $$;

create or replace function public.valid_attachments(att jsonb, prefix text) returns boolean
language sql immutable set search_path = public as $$
  select att is not null and jsonb_typeof(att) = 'array' and jsonb_array_length(att) <= 10
     and not exists (select 1 from jsonb_array_elements(att) a
                      where left(coalesce(a->>'path',''), length(prefix)) <> prefix
                         or a->>'path' ~ '(^|/)\.\.(/|$)' or a->>'path' like '%//%')
$$;
