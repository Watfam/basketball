-- Marks a game as an ACSC conference game (the asterisk on the printed schedule).
alter table hoops.games add column if not exists is_conference boolean not null default false;

-- The one game already known to be a conference game: the Dec 10 Central Alabama game
-- (seed_0026 gave it the "ACSC conference game" note). Others are marked in the app.
update hoops.games
set is_conference = true
where tournament_note ilike 'ACSC conference game%';
