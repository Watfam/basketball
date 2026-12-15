import { loadTeamStats } from "@/lib/stats/load";
import { NOT_READY } from "@/lib/stats/store";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { NotReady } from "@/components/stats/ui";
import { SeasonView, type SeasonParams } from "@/components/stats/season/season-view";

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<SeasonParams>;
}) {
  const [{ teamId }, sp] = await Promise.all([params, searchParams]);
  const { teamName, load, season } = await loadTeamStats(teamId);
  const base = `/teams/${teamId}/stats`;
  const n = season.games.length;

  const header = (
    <PageHeader back={{ href: `/teams/${teamId}`, label: teamName }} width="wide">
      <HeaderLink href={`${base}/meeting`}>Player meeting</HeaderLink>
      <HeaderLink tone="accent" href={`${base}/import`}>
        Import a game
      </HeaderLink>
    </PageHeader>
  );

  if (load.status !== "ok" || n === 0) {
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 sm:py-8">
          <h1 className="font-display text-3xl uppercase leading-none tracking-wide text-foreground">Stats</h1>
          {load.status === "not-ready" ? (
            <NotReady message={NOT_READY} />
          ) : load.status === "error" ? (
            <NotReady message={load.message} />
          ) : (
            <EmptyState
              eyebrow="No games yet"
              title="Bring in your first game"
              subtitle="Export the play-by-play and box score from EasyStats and drop them in. Every shot, quarter and lineup is analysed for you."
              action={<ButtonLink href={`${base}/import`}>Import a game</ButtonLink>}
            />
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      {header}
      <SeasonView base={base} teamName={teamName} season={season} sp={sp} />
    </div>
  );
}
