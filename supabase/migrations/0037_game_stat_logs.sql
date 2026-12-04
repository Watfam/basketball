-- ============================================================================
-- Hardwood Lab — migration 0037: game stat logs
--
-- One row per game tracked in EasyStats. `log` is the normalised play-by-play
-- (every shot with its court location, assists, rebounds, steals, turnovers,
-- blocks, free throws and who was on the floor) as produced by
-- src/lib/stats/parse.ts; `box` is EasyStats's own box-score CSV, kept so the
-- app can show that its numbers agree with EasyStats and fill in minutes for
-- a game that was tracked without a clock.
--
-- Everything on the Stats pages (box scores, season and player stats, shot
-- charts, game flow, win probability) is computed from these rows, so the
-- app never stores a stat that could drift from the play log.
--
-- game_id links to the schedule row when one matches by date and opponent;
-- it's nullable and set null on delete so a stat log outlives a schedule edit.
-- (team_id, es_game_id) is unique so importing the same export twice is a
-- no-op instead of a duplicate.
--
-- Coach-only, like games and practice_sessions.
-- ============================================================================

create table hoops.game_stat_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  game_id uuid references hoops.games (id) on delete set null,
  opponent text not null,
  game_date date not null,
  location text check (location in ('home', 'away', 'neutral')),
  es_game_id text,
  log jsonb not null,
  box jsonb,
  created_at timestamptz not null default now()
);

create index game_stat_logs_team_idx on hoops.game_stat_logs (team_id, game_date);
create unique index game_stat_logs_team_es_game_idx
  on hoops.game_stat_logs (team_id, es_game_id)
  where es_game_id is not null;

alter table hoops.game_stat_logs enable row level security;

create policy game_stat_logs_team_all on hoops.game_stat_logs
  for all using (
    hoops.is_team_owner(game_stat_logs.team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = game_stat_logs.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant all on hoops.game_stat_logs to anon, authenticated, service_role;
