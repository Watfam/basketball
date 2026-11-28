-- Plan-level details that sit beside a practice's drill list: start time, the offense and defense
-- focus lines, the two team names and the scrimmage splits. One jsonb column, read and written as a
-- whole with the plan (the drill list itself is already jsonb in `blocks`). Empty by default, so every
-- existing plan keeps working untouched.
alter table hoops.practice_plans
  add column if not exists meta jsonb not null default '{}'::jsonb;
