-- ============================================================================
-- Hardwood Lab - migration 0047: lining up game film by reading the scoreboard
--
-- Builds on 0043 (run that first). A coach taps Auto-sync on a game that has a
-- video. The app records the request here; the Mac worker downloads the video,
-- reads the game clock off the scoreboard shown in the picture, and writes the
-- readings back. The app turns those readings into proposed anchors that the
-- coach confirms.
--
-- sync_status is one of: none, queued, working, done, failed.
-- sync_samples: [{ "t": 61.2, "c": 412 }]  video second, game clock seconds left.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0047_remove_film_sync.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

alter table hoops.game_film add column if not exists sync_status text not null default $$none$$;
alter table hoops.game_film add column if not exists sync_error text;
alter table hoops.game_film add column if not exists sync_samples jsonb not null default '[]'::jsonb;
alter table hoops.game_film add column if not exists sync_requested_at timestamptz;
alter table hoops.game_film add column if not exists sync_finished_at timestamptz;
