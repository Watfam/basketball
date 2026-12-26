-- Undoes migration 0048_film_tags.sql.
alter table hoops.game_film drop column if exists tag_finished_at;
alter table hoops.game_film drop column if exists tag_requested_at;
alter table hoops.game_film drop column if exists tag_results;
alter table hoops.game_film drop column if exists tag_request;
alter table hoops.game_film drop column if exists tag_error;
alter table hoops.game_film drop column if exists tag_status;
alter table hoops.game_film drop column if exists tags;
