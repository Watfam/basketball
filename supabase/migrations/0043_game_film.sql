-- ============================================================================
-- Hardwood Lab - migration 0043: game film and player highlight clips
--
-- One row per game that has a video. video_id is the YouTube id (the page
-- builds every link from it). anchors are the points the coach confirmed
-- while watching: each one says this second of the game clock is at this
-- second of the video, and the app estimates every other moment between
-- them. marks are clips the coach added by hand for things the play-by-play
-- does not have.
--
-- anchors: [{ "sec": 0, "at": 95, "n": null }, { "sec": 412, "at": 801, "n": 37 }]
-- marks:   [{ "id": "m1", "at": 1500, "playerId": "92D64451", "label": "Great pass" }]
--
-- Same RLS as hoops.game_stat_logs (0037): the owning coach, or any team
-- member with role coach or assistant_coach, can read and write.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0043_remove_game_film.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create table if not exists hoops.game_film (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  game_id uuid not null references hoops.games (id) on delete cascade,
  video_id text not null,
  anchors jsonb not null default '[]'::jsonb,
  marks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (game_id)
);

create index if not exists game_film_team_idx on hoops.game_film (team_id);

alter table hoops.game_film enable row level security;

drop policy if exists game_film_team_all on hoops.game_film;
create policy game_film_team_all on hoops.game_film
  for all using (
    hoops.is_team_owner(game_film.team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = game_film.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant all on hoops.game_film to anon, authenticated, service_role;
