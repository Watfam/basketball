import { notFound, redirect } from "next/navigation";
import { FilmHeader, FilmTabs } from "@/components/film/film-tabs";
import { FilmHub, type HubGame } from "@/components/film/film-hub";
import { PageHeader } from "@/components/ui/page-header";
import { loadTeamFilm } from "@/lib/film/team-film";
import { listReels } from "@/lib/film/store";
import { loadTeamStats } from "@/lib/stats/load";
import { createClient } from "@/lib/supabase/server";

export default async function FilmHubPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { stored } = await loadTeamStats(teamId);
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");
  const [{ data: { user } }, { data: team }, film, reels] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("id, name").eq("id", teamId).maybeSingle(),
    loadTeamFilm(hoops, teamId, stored),
    listReels(hoops, teamId),
  ]);
  if (!user) redirect("/login");
  if (!team) notFound();

  const reelCount = new Map<string, number>();
  for (const r of reels.reels) reelCount.set(r.gameId, (reelCount.get(r.gameId) ?? 0) + 1);
  // Only games already played (or with film attached); the server runs in UTC, so "today" is read in the team's time zone.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const games: HubGame[] = film.games.filter((g) => g.date <= today || g.videoId !== null).map((g) => ({
    id: g.id,
    name: g.name,
    dateLabel: g.dateLabel,
    videoId: g.videoId,
    hasLog: g.log !== null,
    state: g.status.state,
    percent: g.status.percent,
    clips: g.clips.length,
    reels: reelCount.get(g.id) ?? 0,
  }));

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}`, label: team.name, fixed: true }} width="md" />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 py-5 sm:py-8">
        <FilmHeader />
        <FilmTabs teamId={teamId} current="games" />
        {film.notReady || film.error ? (
          <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">
            {film.error ?? "Game film needs a database update (migration 0043) that has not been run yet. Run it in the Supabase SQL editor and this page fills in."}
          </p>
        ) : games.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-5 text-center text-sm text-foreground-dim">No games played yet. Once a game is played, its film shows up here.</p>
        ) : (
          <FilmHub teamId={teamId} games={games} />
        )}
      </main>
    </div>
  );
}
