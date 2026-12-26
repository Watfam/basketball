-- Undoes migration 0047_film_sync.sql.
alter table hoops.game_film drop column if exists sync_finished_at;
alter table hoops.game_film drop column if exists sync_requested_at;
alter table hoops.game_film drop column if exists sync_samples;
alter table hoops.game_film drop column if exists sync_error;
alter table hoops.game_film drop column if exists sync_status;
