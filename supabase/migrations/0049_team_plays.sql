-- ============================================================================
-- Hardwood Lab - migration 0049: a team's own plays, built from scratch
--
-- A library play edit (hoops.play_edits, 0028) only ever edits something
-- that already exists in the static library.ts array - there is nowhere to
-- save a play a coach draws up from nothing. This gives one of those a real
-- row of its own: the same free-standing shape hoops.team_diagrams (0042)
-- already uses for drills and whiteboard boards, plus the playbook-specific
-- fields a drill does not need - category (so it lands in the right part of
-- the playbook and the export), and vs (the short situation tag shown on
-- its card, same as a library play's).
--
-- Same RLS as hoops.play_edits (0028) and hoops.team_diagrams (0042): the
-- owning coach, or any team member with role coach or assistant_coach, can
-- read and write.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0049_remove_team_plays.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create table if not exists hoops.team_plays (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  category text not null,
  name text not null,
  vs text not null default '',
  about text not null default '',
  keys jsonb not null default '[]'::jsonb,
  frames jsonb not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_plays_team_idx on hoops.team_plays (team_id, updated_at desc);

alter table hoops.team_plays enable row level security;

drop policy if exists team_plays_team_all on hoops.team_plays;
create policy team_plays_team_all on hoops.team_plays
  for all using (
    hoops.is_team_owner(team_plays.team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = team_plays.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant all on hoops.team_plays to anon, authenticated, service_role;
