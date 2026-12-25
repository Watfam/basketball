-- Undoes migration 0046_reel_storage.sql.
-- Removes the storage tracking columns and the delete policies. Files in the reels bucket are not touched.

drop policy if exists reels_files_delete_coach on storage.objects;
drop policy if exists reels_files_select_coach on storage.objects;
drop policy if exists film_reels_delete_coach on hoops.film_reels;
revoke delete on hoops.film_reels from authenticated;
alter table hoops.film_reels drop column if exists mp4_keep;
alter table hoops.film_reels drop column if exists mp4_finished_at;
alter table hoops.film_reels drop column if exists mp4_bytes;
