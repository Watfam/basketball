-- ============================================================================
-- Hardwood Lab - seed_0031_games_conference_flags.sql
--
-- Marks the ACSC conference games (the asterisks on the printed 2026-27
-- schedule) for "Evangel JV Boys". Needs migration 0041 run first.
-- Safe to run twice. Dollar quoting, see seed_0005.
-- ============================================================================

do $body$
declare
  target_team_id uuid;
  n int;
begin
  select id into target_team_id from hoops.teams where name ilike $gm$Evangel JV Boys$gm$;
  if target_team_id is null then
    raise exception $gm$No team named "Evangel JV Boys" found in hoops.teams.$gm$;
  end if;

  update hoops.games g
  set is_conference = true
  where g.team_id = target_team_id
    and (g.game_date, g.opponent) in (
      ($gm$2026-12-10$gm$::date, $gm$Central Alabama$gm$),
      ($gm$2026-12-15$gm$::date, $gm$Tuscaloosa Home Educators$gm$),
      ($gm$2027-01-04$gm$::date, $gm$Central Alabama$gm$),
      ($gm$2027-01-05$gm$::date, $gm$Southern Christian$gm$),
      ($gm$2027-01-08$gm$::date, $gm$Ezekiel Academy$gm$),
      ($gm$2027-01-11$gm$::date, $gm$East Central HomeSchool$gm$),
      ($gm$2027-01-12$gm$::date, $gm$Tuscaloosa Home Educators$gm$),
      ($gm$2027-01-14$gm$::date, $gm$Mt. Pleasant Christian$gm$),
      ($gm$2027-01-19$gm$::date, $gm$Southern Christian$gm$),
      ($gm$2027-01-21$gm$::date, $gm$Mt. Pleasant Christian$gm$),
      ($gm$2027-01-25$gm$::date, $gm$East Central HomeSchool$gm$),
      ($gm$2027-01-28$gm$::date, $gm$Wiregrass$gm$),
      ($gm$2027-01-29$gm$::date, $gm$Ezekiel Academy$gm$),
      ($gm$2027-02-01$gm$::date, $gm$Wiregrass$gm$)
    );
  get diagnostics n = row_count;
  raise notice $gm$Marked % conference games (expected 14).$gm$, n;
end;
$body$;
