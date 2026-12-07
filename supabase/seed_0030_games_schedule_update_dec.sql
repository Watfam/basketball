-- ============================================================================
-- Hardwood Lab - seed_0030_games_schedule_update_dec.sql
--
-- Brings hoops.games for "Evangel JV Boys" in line with the updated Evangel
-- Christian Lightning 2026-27 schedule PDF (JV Boys rows only). Compared
-- row by row against what seed_0018 plus seed_0026 left in the table. Every
-- other JV Boys game already matches and is untouched.
--
-- Changes:
--   Dec 7   home Glen Iris Baptist is gone; the printed schedule has Glen
--           Iris at home on Jan 7, 6:00pm (JV 6, Varsity 7). Dec 7 row is
--           removed and Jan 7 is added.
--   Dec 8   home Valiant Cross tip time is 5:30pm (was 5:00pm).
--   Jan 9   the Wiregrass game that was waiting on a new date is now
--           Mon Feb 1, away at Wiregrass (Dothan), 5:00pm.
--   Feb 13  ACSC JV Tournament note now says it is hosted by East Central.
--
-- Run in the Supabase SQL Editor. Safe to run twice. Every update and delete
-- skips a game that already has a result or a stat log attached, and the
-- script says so if it skipped one.
--
-- Dollar quoting ($gm$...$gm$), no apostrophes in comments: see seed_0005.
-- ============================================================================

do $body$
declare
  target_team_id uuid;
  n int;
begin
  select id into target_team_id
  from hoops.teams
  where name ilike $gm$Evangel JV Boys$gm$;

  if target_team_id is null then
    raise exception $gm$No team named "Evangel JV Boys" found in hoops.teams - check the exact name and edit this script to match.$gm$;
  end if;

  -- Dec 7: no game on this date any more.
  delete from hoops.games g
  where g.team_id = target_team_id
    and g.game_date = $gm$2026-12-07$gm$
    and g.opponent = $gm$Glen Iris Baptist$gm$
    and g.team_score is null and g.opponent_score is null
    and not exists (select 1 from hoops.game_stat_logs s where s.game_id = g.id);
  get diagnostics n = row_count;
  if n = 0 and exists (select 1 from hoops.games where team_id = target_team_id and game_date = $gm$2026-12-07$gm$ and opponent = $gm$Glen Iris Baptist$gm$) then
    raise notice $gm$Dec 7 Glen Iris row left in place: it has a result or stat log. Check it by hand.$gm$;
  end if;

  -- Jan 7: home vs Glen Iris, JV 6pm.
  insert into hoops.games (team_id, opponent, is_tbd, game_date, game_time, location, tournament_note)
  select target_team_id, $gm$Glen Iris Baptist$gm$, false, $gm$2027-01-07$gm$::date, $gm$6:00pm$gm$, $gm$home$gm$, $gm$JV and Varsity Boys only$gm$
  where not exists (
    select 1 from hoops.games
    where team_id = target_team_id and game_date = $gm$2027-01-07$gm$ and opponent = $gm$Glen Iris Baptist$gm$
  );

  -- Dec 8: tip time.
  update hoops.games g
  set game_time = $gm$5:30pm$gm$
  where g.team_id = target_team_id
    and g.game_date = $gm$2026-12-08$gm$
    and g.opponent = $gm$Valiant Cross Academy$gm$
    and g.team_score is null and g.opponent_score is null;

  -- Jan 9 -> Feb 1: the rescheduled Wiregrass game. Skipped if Feb 1 already exists.
  update hoops.games g
  set game_date = $gm$2027-02-01$gm$,
      game_time = $gm$5:00pm$gm$,
      location = $gm$away$gm$,
      tournament_note = null
  where g.team_id = target_team_id
    and g.game_date = $gm$2027-01-09$gm$
    and g.opponent = $gm$Wiregrass$gm$
    and g.team_score is null and g.opponent_score is null
    and not exists (
      select 1 from hoops.games x
      where x.team_id = target_team_id and x.game_date = $gm$2027-02-01$gm$ and x.opponent = $gm$Wiregrass$gm$
    );

  -- Feb 13: ACSC JV Tournament host.
  update hoops.games g
  set tournament_note = $gm$ACSC JV Tournament - hosted by East Central$gm$
  where g.team_id = target_team_id
    and g.game_date = $gm$2027-02-13$gm$
    and g.tournament_note like $gm$ACSC JV Tournament%$gm$
    and g.team_score is null and g.opponent_score is null;
end;
$body$;
