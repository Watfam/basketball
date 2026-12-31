-- Undoes migration 0049_team_plays.sql.
-- Every team's own from-scratch plays are deleted. Library plays and their edits are untouched.

drop policy if exists team_plays_team_all on hoops.team_plays;
drop table if exists hoops.team_plays;
