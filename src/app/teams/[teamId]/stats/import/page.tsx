import { loadRosterEntries, loadTeamStats } from "@/lib/stats/load";
import { NOT_READY } from "@/lib/stats/store";
import { PageHeader } from "@/components/ui/page-header";
import { ImportForm } from "@/components/stats/import-form";
import { NotReady } from "@/components/stats/ui";

export default async function ImportStatsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const [{ teamName, load }, roster] = await Promise.all([loadTeamStats(teamId), loadRosterEntries(teamId)]);
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/stats`, label: "Stats" }} />
      <main className="mx-auto w-full max-w-lg flex-1 space-y-4 px-4 py-5 sm:py-8">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-accent">{teamName}</p>
          <h1 className="font-display text-3xl uppercase leading-none tracking-wide text-foreground">Import a game</h1>
        </div>
        {load.status === "not-ready" ? <NotReady message={NOT_READY} /> : <ImportForm teamId={teamId} roster={roster} />}
      </main>
    </div>
  );
}
