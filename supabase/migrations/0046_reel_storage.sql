-- ============================================================================
-- Hardwood Lab - migration 0046: highlight reel storage tracking and cleanup
--
-- Builds on 0044 and 0045 (run those first). The Highlights area shows how much
-- of the free storage the MP4 files use, lets a coach pick reels and delete
-- them, and a daily job removes MP4 files that are 30 days old unless a coach
-- marked the reel Keep.
--
-- New columns on hoops.film_reels:
--   mp4_bytes        size of the finished file, written by the MP4 job
--   mp4_finished_at  when the file was made, used by the 30 day cleanup
--   mp4_keep         true means the cleanup leaves this file alone
--
-- Coaches can now delete a reel row, and delete and read the matching file in
-- the reels storage bucket (the first folder in the file path is the reel id).
-- Files already uploaded are given their size from the storage table.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0046_remove_reel_storage.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

alter table hoops.film_reels add column if not exists mp4_bytes bigint;
alter table hoops.film_reels add column if not exists mp4_finished_at timestamptz;
alter table hoops.film_reels add column if not exists mp4_keep boolean not null default false;

update hoops.film_reels r
set mp4_bytes = (o.metadata ->> $$size$$)::bigint,
    mp4_finished_at = coalesce(r.mp4_finished_at, o.created_at)
from storage.objects o
where o.bucket_id = $$reels$$
  and o.name = r.mp4_path
  and r.mp4_bytes is null;

drop policy if exists film_reels_delete_coach on hoops.film_reels;
create policy film_reels_delete_coach on hoops.film_reels
  for delete using (hoops.is_team_owner(team_id) or hoops.is_team_coach(team_id));

grant select, insert, update, delete on hoops.film_reels to authenticated, service_role;

drop policy if exists reels_files_select_coach on storage.objects;
create policy reels_files_select_coach on storage.objects
  for select to authenticated using (
    bucket_id = $$reels$$
    and exists (
      select 1 from hoops.film_reels r
      where r.id::text = (storage.foldername(name))[1]
        and (hoops.is_team_owner(r.team_id) or hoops.is_team_coach(r.team_id))
    )
  );

drop policy if exists reels_files_delete_coach on storage.objects;
create policy reels_files_delete_coach on storage.objects
  for delete to authenticated using (
    bucket_id = $$reels$$
    and exists (
      select 1 from hoops.film_reels r
      where r.id::text = (storage.foldername(name))[1]
        and (hoops.is_team_owner(r.team_id) or hoops.is_team_coach(r.team_id))
    )
  );
