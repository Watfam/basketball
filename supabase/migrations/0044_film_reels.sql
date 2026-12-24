-- ============================================================================
-- Hardwood Lab - migration 0044: shareable highlight reel links
--
-- A coach picks a player's clips on the game film screen and shares one link
-- that plays them back to back for anyone, no login (a parent, a grandparent,
-- a recruiter). Like the playbook export links (migration 0031) a shared reel
-- is a frozen snapshot: the YouTube id plus the clip windows as they were when
-- the link was made, so re-lining the film later never changes a link someone
-- already has.
--
-- Unlike 0031 there is no public SELECT policy, so nobody can list every reel
-- through the API. The public page reads one reel through get_film_reel(id), a
-- security definer function that returns exactly that row to anyone holding
-- the unguessable uuid. Only a coach on the team (or its owner) can create or
-- see the rows directly.
--
-- Safe to run twice.
--
-- To undo: supabase/rollback/0044_remove_film_reels.sql
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create table if not exists hoops.film_reels (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  game_id uuid not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  title text not null,
  subtitle text,
  video_id text not null,
  clips jsonb not null default $$[]$$::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists film_reels_team_id_idx on hoops.film_reels (team_id);

alter table hoops.film_reels enable row level security;

drop policy if exists film_reels_select_coach on hoops.film_reels;
create policy film_reels_select_coach on hoops.film_reels
  for select using (
    hoops.is_team_owner(team_id)
    or exists (
      select 1 from hoops.team_members tm
      where tm.team_id = film_reels.team_id
        and tm.user_id = auth.uid()
        and tm.role in ('coach', 'assistant_coach')
    )
  );

drop policy if exists film_reels_insert_coach on hoops.film_reels;
create policy film_reels_insert_coach on hoops.film_reels
  for insert with check (
    created_by = auth.uid()
    and (
      hoops.is_team_owner(team_id)
      or exists (
        select 1 from hoops.team_members tm
        where tm.team_id = film_reels.team_id
          and tm.user_id = auth.uid()
          and tm.role in ('coach', 'assistant_coach')
      )
    )
  );

grant select, insert on hoops.film_reels to authenticated, service_role;

create or replace function hoops.get_film_reel(reel_id uuid)
returns table (title text, subtitle text, video_id text, clips jsonb)
language sql
stable
security definer
set search_path = hoops, public
as $$
  select r.title, r.subtitle, r.video_id, r.clips
  from hoops.film_reels r
  where r.id = reel_id;
$$;

revoke all on function hoops.get_film_reel(uuid) from public;
grant execute on function hoops.get_film_reel(uuid) to anon, authenticated, service_role;
