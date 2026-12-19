-- v31 : textes de présentation des pages modifiables par le Fondateur ou un administrateur ayant le droit « texts ».
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated
  using (public.has_perm('settings') or (public.has_perm('texts') and key like 'desc:%'))
  with check (public.has_perm('settings') or (public.has_perm('texts') and key like 'desc:%'));
