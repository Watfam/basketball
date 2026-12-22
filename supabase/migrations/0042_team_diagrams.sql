-- ============================================================================
-- Hardwood Lab - migration 0042: a team's own drills and whiteboard diagrams
--
-- The play library is code, and a play edit needs a library play to hang
-- on. A drill or a whiteboard diagram has no library play, so it needs a
-- home of its own. One row is one diagram: a name, a few lines on what it
-- is for, the coaching points, tags, how long it runs, whether it is drawn
-- on a half court or the full floor, and the steps themselves (the same
-- frames a play uses, including cones, chairs, shaded zones and marker).
--
-- kind is drill (something run in practice) or board (a talking-point
-- diagram that is not a drill).
--
-- Same RLS as hoops.play_edits (0028) and hoops.team_hidden_plays (0035):
-- the owning coach, or any team member with role coach or assistant_coach,
-- can read and write.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0042_remove_team_diagrams.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create table if not exists hoops.team_diagrams (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  kind text not null default 'drill' check (kind in ('drill', 'board')),
  name text not null,
  about text not null default '',
  keys jsonb not null default '[]'::jsonb,
  tags text[] not null default '{}',
  minutes integer check (minutes is null or (minutes > 0 and minutes <= 240)),
  court text not null default 'half' check (court in ('half', 'full')),
  frames jsonb not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_diagrams_team_idx on hoops.team_diagrams (team_id, updated_at desc);

alter table hoops.team_diagrams enable row level security;

drop policy if exists team_diagrams_team_all on hoops.team_diagrams;
create policy team_diagrams_team_all on hoops.team_diagrams
  for all using (
    hoops.is_team_owner(team_diagrams.team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = team_diagrams.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant all on hoops.team_diagrams to anon, authenticated, service_role;
