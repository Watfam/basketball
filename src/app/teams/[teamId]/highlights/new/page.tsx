import { notFound, redirect } from "next/navigation";
import { ReelBuilder, type BuilderGame } from "@/components/highlights/reel-builder";
import { PageHeader } from "@/components/ui/page-header";
import { buildClips, highlightMoments } from "@/lib/film/clips";
import { listReels, loadFilm } from "@/lib/film/store";
import { usedBytes } from "@/lib/film/storage";
import { loadTeamStats } from "@/lib/stats/load";
import { createClient } from "@/lib/supabase/server";

export default async function NewReelPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { stored } = await loadTeamStats(teamId);
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");
  const [{ data: { user } }, { data: team }, { data: games }, list] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("teams").select("id, name").eq("id", teamId).maybeSingle(),
    hoops.from("games").select("id, opponent, game_date, location").eq("team_id", teamId).order("game_date", { ascending: false }),
    listReels(hoops, teamId),
  ]);
  if (!user) redirect("/login");
  if (!team) notFound();

  const builder: BuilderGame[] = [];
  for (const game of (games ?? []) as { id: string; opponent: string; game_date: string; location: string }[]) {
    const load = await loadFilm(hoops, teamId, game.id);
    if (load.status !== "ok" || !load.film) continue;
    let log = stored.find((s) => s.gameId === game.id)?.log ?? null;
    if (!log) {
      const sameDay = stored.filter((s) => s.log.date === game.game_date);
      if (sameDay.length === 1) log = sameDay[0].log;
    }
    const clips = buildClips(log ? highlightMoments(log) : [], load.film.anchors, load.film.marks);
    const date = new Date(game.game_date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const name = `${game.location === "away" ? "at" : "vs"} ${game.opponent}`;
    builder.push({
      id: game.id,
      name,
      date,
      videoId: load.film.videoId,
      players: log ? log.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name })) : [],
      clips,
    });
  }

  const used = usedBytes(list.reels.map((r) => ({ mp4Status: r.mp4.status, bytes: r.bytes })));

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/highlights`, label: "Highlights", fixed: true }} width="md" />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 py-5 sm:py-8">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Highlight reels</p>
          <h1 className="font-display mt-1.5 text-3xl uppercase leading-none tracking-wide text-foreground">New reel</h1>
        </div>
        <ReelBuilder teamId={teamId} games={builder} used={used} />
      </main>
    </div>
  );
}
