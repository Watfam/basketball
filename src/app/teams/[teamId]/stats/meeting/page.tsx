import { loadRosterEntries, loadTeamStats } from "@/lib/stats/load";
import { meetingInput } from "@/lib/stats/meeting";
import { PageHeader } from "@/components/ui/page-header";
import { NotReady } from "@/components/stats/ui";
import { MeetingView } from "@/components/stats/meeting/meeting-view";

export default async function PlayerMeetingPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ player?: string }>;
}) {
  const [{ teamId }, { player }] = await Promise.all([params, searchParams]);
  const [{ teamName, load, season }, roster] = await Promise.all([loadTeamStats(teamId), loadRosterEntries(teamId)]);
  const input = meetingInput(season, roster);

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/stats?tab=players`, label: "Stats" }} width="wide" />
      <main data-wide className="mx-auto w-full max-w-md flex-1 px-4 py-5 sm:py-8">
        {load.status === "ok" && input.players.length > 0 ? (
          <MeetingView input={input} initialPlayer={player ?? null} teamName={teamName} teamId={teamId} />
        ) : (
          <NotReady message={load.status === "error" ? load.message : "Import a game and the player meeting screen fills in."} />
        )}
      </main>
    </div>
  );
}
