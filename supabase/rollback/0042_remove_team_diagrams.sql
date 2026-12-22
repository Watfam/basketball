-- Undoes migration 0042_team_diagrams.sql.
-- Every team's saved drills and whiteboard diagrams are deleted. Practice plans that point at one simply lose the picture.

drop policy if exists team_diagrams_team_all on hoops.team_diagrams;
drop table if exists hoops.team_diagrams;
