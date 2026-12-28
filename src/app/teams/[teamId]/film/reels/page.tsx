import { notFound, redirect } from "next/navigation";
import { FilmHeader, FilmTabs } from "@/components/film/film-tabs";
import { ReelLibrary } from "@/components/highlights/reel-library";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listReels } from "@/lib/film/store";
import { createClient } from "@/lib/supabase/server";

export const GAME_COLORS = ["#7F77DD", "#1D9E75", "#D85A30", "#378ADD", "#BA7517", "#D4537E"];

export default async function ReelsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");
  const [{ data: { user } }, { data: team }, list, { data: games }] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("id, name").eq("id", teamId).maybeSingle(),
    listReels(hoops, teamId),
    hoops.from("games").select("id, opponent, game_date, location").eq("team_id", teamId),
  ]);
  if (!user) redirect("/login");
  if (!team) notFound();

  const byGame = new Map((games ?? []).map((g: { id: string; opponent: string; game_date: string; location: string }) => [g.id, g]));
  const gameIds = [...new Set(list.reels.map((r) => r.gameId))].sort((a, b) => (byGame.get(a)?.game_date ?? "").localeCompare(byGame.get(b)?.game_date ?? ""));
  const libraryGames = gameIds.map((id, i) => {
    const g = byGame.get(id);
    return { id, color: GAME_COLORS[i % GAME_COLORS.length], label: g ? `${g.location === "away" ? "at" : "vs"} ${g.opponent}` : "Deleted game" };
  });

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}`, label: team.name, fixed: true }} width="md" />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 py-5 sm:py-8">
        <FilmHeader />
        <FilmTabs teamId={teamId} current="reels" />
        <div className="flex justify-end">
          {/* Plain anchor: this page embeds a YouTube player, which needs the full page load to get the right isolation headers (see next.config.ts). */}
          <a href={`/teams/${teamId}/film/reels/new`} className={buttonClass({ size: "sm" })}>
            New reel
          </a>
        </div>
        {list.error ? (
          <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">{list.error}</p>
        ) : list.reels.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-5 text-center text-sm text-foreground-dim">
            No reels yet. Tap New reel for one player in one game, or build one across games from the Clips tab.
          </p>
        ) : (
          <ReelLibrary teamId={teamId} reels={list.reels} games={libraryGames} />
        )}
      </main>
    </div>
  );
}
