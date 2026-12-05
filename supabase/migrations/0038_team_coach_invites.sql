-- ============================================================================
-- Hardwood Lab - migration 0038: invite another coach to a team
--
-- Run in the Supabase SQL Editor after 0037.
--
-- The owner of a team makes a one-time invite link. The other coach signs up
-- (or signs in), opens the link and is added to the team as an assistant
-- coach. After that they see the same team the owner does: plays, practice
-- plans, games, stats, scouting. Only the owner can edit the team itself,
-- change the roster, or invite more people.
--
-- What already worked: the team tables, games, practice plans, plays and
-- stat logs all allow any team_members row with role coach or assistant_coach.
--
-- What this adds:
--   1. team_invites: one row per link, owner only, single use, 14 days.
--   2. peek_team_invite / redeem_team_invite: the two functions the join page
--      calls. They run as the table owner so a person who is not on the team
--      yet can use a valid code, and nothing else.
--   3. Read access for coaches to the roster rows and the player names on it,
--      through security definer helpers so the policies do not recurse.
--   4. game_plans and scouting_notes open to coaches (they were owner only).
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

create unique index if not exists team_members_one_coach_row_idx
  on hoops.team_members (team_id, user_id)
  where user_id is not null and role in ($r$coach$r$, $r$assistant_coach$r$);

create table if not exists hoops.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references hoops.teams (id) on delete cascade,
  code text not null unique,
  role text not null default $r$assistant_coach$r$ check (role = $r$assistant_coach$r$),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval $i$14 days$i$),
  revoked_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);

create index if not exists team_invites_team_idx on hoops.team_invites (team_id, created_at);

alter table hoops.team_invites enable row level security;

drop policy if exists team_invites_owner_all on hoops.team_invites;
create policy team_invites_owner_all on hoops.team_invites
  for all using (hoops.is_team_owner(team_invites.team_id))
  with check (hoops.is_team_owner(team_invites.team_id));

grant all on hoops.team_invites to authenticated, service_role;

-- Is the caller a coach on this team (not counting ownership)?
create or replace function hoops.is_team_coach(check_team_id uuid)
returns boolean
language sql
security definer
stable
set search_path = hoops, pg_catalog
as $body$
  select exists (
    select 1 from hoops.team_members tm
    where tm.team_id = check_team_id
      and tm.user_id = auth.uid()
      and tm.role in ($r$coach$r$, $r$assistant_coach$r$)
  );
$body$;

revoke all on function hoops.is_team_coach(uuid) from public;
grant execute on function hoops.is_team_coach(uuid) to authenticated, service_role;

-- Is the caller a coach on any team this player is on?
create or replace function hoops.coaches_player(check_player_id uuid)
returns boolean
language sql
security definer
stable
set search_path = hoops, pg_catalog
as $body$
  select exists (
    select 1 from hoops.team_members tm
    where tm.player_id = check_player_id
      and (hoops.is_team_owner(tm.team_id) or hoops.is_team_coach(tm.team_id))
  );
$body$;

revoke all on function hoops.coaches_player(uuid) from public;
grant execute on function hoops.coaches_player(uuid) to authenticated, service_role;

drop policy if exists team_members_coach_select on hoops.team_members;
create policy team_members_coach_select on hoops.team_members
  for select using (hoops.is_team_coach(team_members.team_id));

drop policy if exists players_team_coach_select on hoops.players;
create policy players_team_coach_select on hoops.players
  for select using (hoops.coaches_player(players.id));

drop policy if exists game_plans_team_all on hoops.game_plans;
create policy game_plans_team_all on hoops.game_plans
  for all using (
    hoops.is_team_owner(game_plans.team_id) or hoops.is_team_coach(game_plans.team_id)
  );

drop policy if exists scouting_notes_team_all on hoops.scouting_notes;
create policy scouting_notes_team_all on hoops.scouting_notes
  for all using (
    hoops.is_team_owner(scouting_notes.team_id) or hoops.is_team_coach(scouting_notes.team_id)
  );

-- The join page asks: what team is this code for? Null when the code is bad,
-- used, revoked or expired.
create or replace function hoops.peek_team_invite(invite_code text)
returns text
language sql
security definer
stable
set search_path = hoops, pg_catalog
as $body$
  select t.name
  from hoops.team_invites i
  join hoops.teams t on t.id = i.team_id
  where i.code = invite_code
    and i.revoked_at is null
    and i.used_at is null
    and i.expires_at > now()
    and auth.uid() is not null;
$body$;

revoke all on function hoops.peek_team_invite(text) from public;
grant execute on function hoops.peek_team_invite(text) to authenticated, service_role;

-- Join the team. Returns the team id. Someone who is already the owner or a
-- coach on the team just gets the id back and the invite stays unused.
create or replace function hoops.redeem_team_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = hoops, pg_catalog
as $body$
declare
  inv hoops.team_invites%rowtype;
  me uuid := auth.uid();
begin
  if me is null then
    raise exception $m$Sign in first.$m$;
  end if;

  select * into inv from hoops.team_invites where code = invite_code for update;
  if not found then
    raise exception $m$This invite link is not valid.$m$;
  end if;

  if hoops.is_team_owner(inv.team_id) or hoops.is_team_coach(inv.team_id) then
    return inv.team_id;
  end if;

  if inv.revoked_at is not null or inv.used_at is not null or inv.expires_at <= now() then
    raise exception $m$This invite link has already been used or has expired. Ask for a new one.$m$;
  end if;

  insert into hoops.team_members (team_id, user_id, role)
  values (inv.team_id, me, inv.role);

  update hoops.team_invites set used_at = now(), used_by = me where id = inv.id;

  return inv.team_id;
end;
$body$;

revoke all on function hoops.redeem_team_invite(text) from public;
grant execute on function hoops.redeem_team_invite(text) to authenticated, service_role;
