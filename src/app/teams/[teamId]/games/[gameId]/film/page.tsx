import Link from "next/link";
import { notFound } from "next/navigation";
import { FilmRoom } from "@/components/film/film-room";
import { PageHeader } from "@/components/ui/page-header";
import { highlightMoments } from "@/lib/film/clips";
import { FILM_NOT_READY, loadFilm } from "@/lib/film/store";
import { loadTeamStats } from "@/lib/stats/load";
import { createClient } from "@/lib/supabase/server";

export default async function GameFilmPage({ params }: { params: Promise<{ teamId: string; gameId: string }> }) {
  const { teamId, gameId } = await params;
  const { stored } = await loadTeamStats(teamId);
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");
  const { data: game } = await hoops.from("games").select("id, opponent, game_date, location").eq("id", gameId).eq("team_id", teamId).maybeSingle();
  if (!game) notFound();

  let log = stored.find((s) => s.gameId === gameId)?.log ?? null;
  if (!log) {
    const sameDay = stored.filter((s) => s.log.date === game.game_date);
    if (sameDay.length === 1) log = sameDay[0].log;
  }
  const filmLoad = await loadFilm(hoops, teamId, gameId);

  const where = game.location === "away" ? "at" : "vs";
  const gameName = `${where} ${game.opponent}`;
  const date = new Date(game.game_date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/games/${gameId}`, label: "Game" }} width="md" />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5 sm:py-8">
        <div className="mb-4">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Game film · {date}</p>
          <h1 className="font-display mt-1.5 text-3xl uppercase leading-none tracking-wide text-foreground">{gameName}</h1>
          <Link href={`/teams/${teamId}/highlights`} className="mt-2 inline-block text-xs font-bold uppercase tracking-[0.1em] text-accent underline">
            Saved reels and storage
          </Link>
        </div>
        <FilmRoom
          teamId={teamId}
          gameId={gameId}
          gameName={`${gameName} ${date}`}
          players={log ? log.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name })) : []}
          moments={log ? highlightMoments(log) : []}
          initial={filmLoad.status === "ok" ? filmLoad.film : null}
          notReady={filmLoad.status === "not-ready" ? FILM_NOT_READY : filmLoad.status === "error" ? filmLoad.message : null}
        />
      </main>
    </div>
  );
}
