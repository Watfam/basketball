-- Undoes migration 0044_film_reels.sql.
-- Drops every shared highlight reel link. The film, anchors and clips themselves are untouched; only already-shared links stop working.

drop function if exists hoops.get_film_reel(uuid);
drop policy if exists film_reels_select_coach on hoops.film_reels;
drop policy if exists film_reels_insert_coach on hoops.film_reels;
drop table if exists hoops.film_reels;
