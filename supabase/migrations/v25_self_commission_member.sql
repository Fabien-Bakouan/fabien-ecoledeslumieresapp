-- v25 : le Fondateur (et les admins « commissions ») peuvent s'afficher comme membres d'une commission.
-- Activé : ils sont comptés et apparaissent dans la liste des membres. Désactivé : accès discret comme avant.
create or replace function public.set_self_commission_member(cid text, p_on boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not (public.is_super() or public.has_perm('commissions')) then raise exception 'Action non autorisée.'; end if;
  if not exists (select 1 from public.commissions where id = cid) then raise exception 'Commission introuvable.'; end if;
  if p_on then
    insert into public.commission_members (commission_id, user_id, status) values (cid, auth.uid(), 'approved')
      on conflict (commission_id, user_id) do update set status = 'approved';
  else
    delete from public.commission_members where commission_id = cid and user_id = auth.uid();
  end if;
end $$;
revoke all on function public.set_self_commission_member(text, boolean) from public, anon;
grant execute on function public.set_self_commission_member(text, boolean) to authenticated;
