-- ============================================================================
-- Hardwood Lab - migration 0048: shot-by-shot film breakdown (offense and defense tags)
--
-- Builds on 0043 and 0047 (run those first). A coach opens the Breakdown tab
-- on a game film and taps Ask for tags. The app records the request here with
-- the video seconds to look at for each shot; the Mac worker watches those
-- stretches and writes its guess for each shot (the offensive action and the
-- defense) to tag_results. The coach confirms or fixes each guess, and what
-- the coach decided is kept in tags.
--
-- tag_status is one of: none, queued, working, done, failed.
-- tag_request: [{ "n": 41, "start": 812, "end": 824 }]  stat-log event number, video seconds.
-- tag_results: [{ "n": 41, "action": "Ball screen", "defense": "3-2 zone" }]
-- tags: [{ "n": 41, "action": "...", "defense": "...", "ai": { "action": "...", "defense": "..." }, "reviewed": true }]
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0048_remove_film_tags.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

alter table hoops.game_film add column if not exists tags jsonb not null default '[]'::jsonb;
alter table hoops.game_film add column if not exists tag_status text not null default $$none$$;
alter table hoops.game_film add column if not exists tag_error text;
alter table hoops.game_film add column if not exists tag_request jsonb not null default '[]'::jsonb;
alter table hoops.game_film add column if not exists tag_results jsonb not null default '[]'::jsonb;
alter table hoops.game_film add column if not exists tag_requested_at timestamptz;
alter table hoops.game_film add column if not exists tag_finished_at timestamptz;
