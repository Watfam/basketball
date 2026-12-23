-- Undoes migration 0043_game_film.sql.
-- Every saved game video link, sync point and hand-marked clip is deleted. Game stats are untouched.

drop policy if exists game_film_team_all on hoops.game_film;
drop table if exists hoops.game_film;
