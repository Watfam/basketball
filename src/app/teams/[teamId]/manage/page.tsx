import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { RosterRow } from "@/components/roster-row";
import { AddRosterForm } from "@/components/add-roster-form";
import { EmptyState } from "@/components/empty-state";
import { CoachInvites, type JoinedCoach, type OpenInvite } from "@/components/coach-invites";
import { sortRoster, type RosterMember } from "@/lib/basketball/team";
import { seasonStart, totalSessions, type SessionRow, type SessionTotals } from "@/lib/basketball/shooting";
import type { InviteKind } from "@/app/actions/invites";

export const metadata = { title: "Manage team" };

/**
 * Team management: the roster and the coaching staff. Everyone who can open the team can read the
 * roster; adding players, editing the team and inviting coaches only render for the owner, matching
 * what RLS lets them do.
 */
export default async function ManageTeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: team },
    { data: memberRows, error: memberError },
    { data: ownPlayers },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.schema("hoops").from("teams").select("id, owner_id, name").eq("id", teamId).maybeSingle(),
    supabase
      .schema("hoops")
      .from("team_members")
      .select(
        "id, role, jersey_number, player_id, roster_name, roster_position, roster_linked_player_id, players!player_id(id, display_name, primary_position)"
      )
      .eq("team_id", teamId)
      .eq("role", "player"),
    supabase.schema("hoops").from("players").select("id, display_name"),
  ]);

  if (!user) redirect("/login");
  if (!team) notFound();
  if (memberError) console.error("Failed to load roster:", memberError.message);

  const isOwner = team.owner_id === user.id;

  const roster = sortRoster((memberRows ?? []) as unknown as RosterMember[]);
  const linkedPlayerIds = new Set(roster.map((m) => m.player_id).filter((id): id is string => Boolean(id)));
  const linkedIdList = [...linkedPlayerIds];

  const { data: rosterShotRows } = linkedIdList.length
    ? await supabase
        .schema("hoops")
        .from("shot_sessions")
        .select("player_id, label, started_at, makes, attempts")
        .in("player_id", linkedIdList)
        .not("ended_at", "is", null)
        .is("deleted_at", null)
        .gt("attempts", 0)
        .gte("started_at", seasonStart().toISOString())
        .limit(1000)
    : { data: [] as (SessionRow & { player_id: string })[] };

  const shootingByPlayer = new Map<string, SessionTotals>();
  for (const id of linkedIdList) {
    shootingByPlayer.set(id, totalSessions((rosterShotRows ?? []).filter((r) => r.player_id === id)));
  }

  let invites: OpenInvite[] = [];
  let coaches: JoinedCoach[] = [];
  if (isOwner) {
    const [{ data: inviteRows }, { data: staffRows }] = await Promise.all([
      supabase
        .schema("hoops")
        .from("team_invites")
        .select("id, code, expires_at, kind, label, used_at, used_by, revoked_at")
        .eq("team_id", teamId)
        .order("created_at", { ascending: false }),
      supabase.schema("hoops").from("team_members").select("user_id").eq("team_id", teamId).eq("role", "assistant_coach"),
    ]);
    const nowIso = new Date().toISOString();
    const rows = (inviteRows ?? []) as {
      id: string;
      code: string;
      expires_at: string;
      kind: InviteKind;
      label: string | null;
      used_at: string | null;
      used_by: string | null;
      revoked_at: string | null;
    }[];
    invites = rows.filter((r) => !r.used_at && !r.revoked_at && r.expires_at > nowIso);
    const onStaff = new Set((staffRows ?? []).map((r) => r.user_id as string));
    coaches = rows
      .filter((r) => r.used_at && r.used_by && onStaff.has(r.used_by))
      .map((r) => ({ userId: r.used_by as string, kind: r.kind, label: r.label, joinedAt: r.used_at as string }));
  }

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}`, label: team.name }}>
        {isOwner && <HeaderLink href={`/teams/${teamId}/edit`}>Edit team</HeaderLink>}
      </PageHeader>

      <main className="mx-auto w-full max-w-lg flex-1 space-y-7 px-4 py-5 sm:py-8">
        <h1 className="font-display text-3xl uppercase leading-none tracking-tight text-foreground">Manage team</h1>

        <section>
          <h2 className="mb-2.5 font-display text-xl uppercase leading-none tracking-wide text-foreground">
            Roster · {roster.length}
          </h2>

          {memberError ? (
            <EmptyState eyebrow="Couldn't load roster" title="Something went wrong" subtitle="Try refreshing the page." />
          ) : roster.length === 0 ? (
            <EmptyState
              eyebrow="No one yet"
              title="Empty roster"
              subtitle="Add players below — most kids won't have a Hardwood Lab account, and that's fine."
            />
          ) : (
            <Card className="divide-y divide-line px-3">
              {roster.map((member) => (
                <RosterRow
                  key={member.id}
                  member={member}
                  teamId={teamId}
                  canOpenPlayer={isOwner}
                  shooting={member.player_id ? shootingByPlayer.get(member.player_id) ?? null : null}
                />
              ))}
            </Card>
          )}

          {isOwner && (
            <div className="mt-3">
              <AddRosterForm teamId={teamId} ownPlayers={ownPlayers ?? []} alreadyLinkedIds={linkedPlayerIds} />
            </div>
          )}
        </section>

        {isOwner && <CoachInvites teamId={teamId} invites={invites} coaches={coaches} />}
      </main>
    </div>
  );
}
