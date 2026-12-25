-- Undoes migration 0045_reel_mp4.sql.
-- Removes the MP4 columns and restores the 0044 version of get_film_reel. Uploaded MP4 files in the reels bucket
-- are not deleted here (Supabase blocks deleting storage rows from SQL); empty the bucket in the dashboard if you want them gone.

drop function if exists hoops.get_film_reel(uuid);
create function hoops.get_film_reel(reel_id uuid)
returns table (title text, subtitle text, video_id text, clips jsonb)
language sql
stable
security definer
set search_path = hoops, public
as $$
  select r.title, r.subtitle, r.video_id, r.clips
  from hoops.film_reels r
  where r.id = reel_id;
$$;
revoke all on function hoops.get_film_reel(uuid) from public;
grant execute on function hoops.get_film_reel(uuid) to anon, authenticated, service_role;

drop policy if exists film_reels_update_coach on hoops.film_reels;
alter table hoops.film_reels drop column if exists mp4_requested_at;
alter table hoops.film_reels drop column if exists mp4_error;
alter table hoops.film_reels drop column if exists mp4_path;
alter table hoops.film_reels drop column if exists mp4_status;
