-- ============================================================================
-- Hardwood Lab - migration 0045: downloadable MP4 for a shared highlight reel
--
-- Builds on 0044 (run that first). A coach taps Make MP4 on a player's reel;
-- the app records the request here and starts a GitHub Actions job. The job
-- downloads just the clip stretches, cuts and captions them with ffmpeg, uploads
-- the finished file to the public storage bucket named reels, and writes the
-- result back onto the same row (status, file path or error).
--
-- mp4_status is one of: none, queued, working, done, failed.
--
-- The storage bucket is public for reading (the file path contains the reel
-- uuid, so it is only reachable by someone holding the link); only the job,
-- using the service role, can write to it.
--
-- get_film_reel now also returns the MP4 columns. A function cannot change its
-- result columns in place, so it is dropped and created again.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0045_remove_reel_mp4.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

alter table hoops.film_reels add column if not exists mp4_status text not null default $$none$$;
alter table hoops.film_reels add column if not exists mp4_path text;
alter table hoops.film_reels add column if not exists mp4_error text;
alter table hoops.film_reels add column if not exists mp4_requested_at timestamptz;

drop policy if exists film_reels_update_coach on hoops.film_reels;
create policy film_reels_update_coach on hoops.film_reels
  for update using (
    hoops.is_team_owner(team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = film_reels.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  ) with check (
    hoops.is_team_owner(team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = film_reels.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant select, insert, update on hoops.film_reels to authenticated, service_role;

drop function if exists hoops.get_film_reel(uuid);
create function hoops.get_film_reel(reel_id uuid)
returns table (title text, subtitle text, video_id text, clips jsonb, mp4_status text, mp4_path text, mp4_error text)
language sql
stable
security definer
set search_path = hoops, public
as $$
  select r.title, r.subtitle, r.video_id, r.clips, r.mp4_status, r.mp4_path, r.mp4_error
  from hoops.film_reels r
  where r.id = reel_id;
$$;

revoke all on function hoops.get_film_reel(uuid) from public;
grant execute on function hoops.get_film_reel(uuid) to anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ($$reels$$, $$reels$$, true, 50000000)
on conflict (id) do update set public = true;
