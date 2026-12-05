-- ============================================================================
-- Hardwood Lab - migration 0040: two kinds of coach invite
--
-- Run in the Supabase SQL Editor after 0038. This does everything 0039 did,
-- so 0039 is not needed (running it as well is harmless).
--
-- An invite is now either:
--   account  the coach makes their own login and can get in from any device
--   guest    the coach taps the link and is in, no email or password, on that
--            one phone or browser (needs Allow anonymous sign-ins turned on
--            in Supabase Authentication settings)
--
-- Also adds an optional label on an invite so the owner can tell links apart,
-- and teaches the join page to ask what an invite is before anyone signs in.
--
-- Dollar quoting and no apostrophes in comments: see seed_0005.
-- ============================================================================

alter table hoops.team_invites
  add column if not exists kind text not null default $k$account$k$;

alter table hoops.team_invites
  drop constraint if exists team_invites_kind_check;
alter table hoops.team_invites
  add constraint team_invites_kind_check check (kind in ($k$account$k$, $k$guest$k$));

alter table hoops.team_invites
  add column if not exists label text;

-- What is this code for? One row (team name and kind) or none when the code is
-- bad, used, revoked or expired. Safe for a visitor who is not signed in: the
-- long random code is what proves they were sent the link.
create or replace function hoops.team_invite_info(invite_code text)
returns table (team_name text, kind text)
language sql
security definer
stable
set search_path = hoops, pg_catalog
as $body$
  select t.name, i.kind
  from hoops.team_invites i
  join hoops.teams t on t.id = i.team_id
  where i.code = invite_code
    and i.revoked_at is null
    and i.used_at is null
    and i.expires_at > now();
$body$;

revoke all on function hoops.team_invite_info(text) from public;
grant execute on function hoops.team_invite_info(text) to anon, authenticated, service_role;

-- Same as before, except an account invite cannot be taken by a guest session:
-- forwarding an account link must not hand out an account-less seat.
create or replace function hoops.redeem_team_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = hoops, pg_catalog
as $body$
declare
  inv hoops.team_invites%rowtype;
  me uuid := auth.uid();
  is_guest boolean := coalesce((auth.jwt() ->> $c$is_anonymous$c$)::boolean, false);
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

  if inv.kind = $k$account$k$ and is_guest then
    raise exception $m$This link needs an account. Create one or sign in, then open the link again.$m$;
  end if;

  insert into hoops.team_members (team_id, user_id, role)
  values (inv.team_id, me, inv.role);

  update hoops.team_invites set used_at = now(), used_by = me where id = inv.id;

  return inv.team_id;
end;
$body$;

revoke all on function hoops.redeem_team_invite(text) from public;
grant execute on function hoops.redeem_team_invite(text) to authenticated, service_role;
