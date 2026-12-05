-- The join page now shows the team name to a visitor who has not signed in
-- yet (they can continue as a guest coach). The invite code is a long random
-- secret, so knowing it is what proves they were sent the link.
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
    and i.expires_at > now();
$body$;

revoke all on function hoops.peek_team_invite(text) from public;
grant execute on function hoops.peek_team_invite(text) to anon, authenticated, service_role;
