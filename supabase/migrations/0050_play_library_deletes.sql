-- ============================================================================
-- Hardwood Lab - migration 0050: permanently deleting a library play
--
-- Migration 0035 let a team hide a library play from its own playbook,
-- reversible, without touching anyone else's view of it. Matt wants
-- something stronger: removing a play from the library altogether, for
-- every team, not just his own copy of it - the library.ts entry is code
-- shipped to everyone, so there is nowhere to "delete a row" from; what we
-- can do is record that it is gone and have every read path treat it that
-- way.
--
-- hoops.play_library_deletes is that record: one row per library play id,
-- no team_id, for the same reason hoops.play_library_overrides (0029) has
-- none - this is not anyone's private choice, it is a statement about the
-- shared library. A row present means "treat this id as gone everywhere."
-- Soft delete only: src/lib/plays/library.ts itself is never touched, so
-- un-deleting later is just removing the row.
--
-- Read/write access is identical to hoops.play_library_overrides: read is
-- any signed-in user (the library is exactly that public already), write
-- is any coach anywhere (owner of any team, or team_members role coach /
-- assistant_coach on any team) - there is no natural team_id to scope a
-- global table by.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0050_remove_play_library_deletes.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create table if not exists hoops.play_library_deletes (
  library_play_id text primary key,
  deleted_at timestamptz not null default now()
);

alter table hoops.play_library_deletes enable row level security;

drop policy if exists play_library_deletes_read on hoops.play_library_deletes;
create policy play_library_deletes_read on hoops.play_library_deletes
  for select using (auth.role() = 'authenticated');

drop policy if exists play_library_deletes_coach_write on hoops.play_library_deletes;
create policy play_library_deletes_coach_write on hoops.play_library_deletes
  for all using (
    exists (select 1 from hoops.teams t where t.owner_id = auth.uid())
    or exists (
      select 1 from hoops.team_members tm
      where tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

grant all on hoops.play_library_deletes to anon, authenticated, service_role;
