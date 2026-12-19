-- v16 : historique du stockage (relevé chaque heure) et alertes au Fondateur.
-- Le code complet des fonctions est dans ../functions-snapshot.sql (private.storage_snapshot, get_storage_history, get_storage_alert, set_storage_alert).
create table if not exists private.storage_history (
  day date primary key, db_bytes bigint not null, files_bytes bigint not null,
  files_count integer not null, members integer not null, updated_at timestamptz not null default now());
create table if not exists private.storage_alert (
  id boolean primary key default true check (id), enabled boolean not null default true,
  threshold integer not null default 80 check (threshold between 30 and 99),
  db_alerted integer not null default 0, files_alerted integer not null default 0);
insert into private.storage_alert (id) values (true) on conflict do nothing;
-- select cron.schedule('edl-storage', '41 * * * *', 'select private.storage_snapshot()');
