-- Undoes migration 0050_play_library_deletes.sql.
-- Every library play id comes back for every team. The static library (src/lib/plays/library.ts) is unaffected.

drop policy if exists play_library_deletes_coach_write on hoops.play_library_deletes;
drop policy if exists play_library_deletes_read on hoops.play_library_deletes;
drop table if exists hoops.play_library_deletes;
