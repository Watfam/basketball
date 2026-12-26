import { notFound, redirect } from "next/navigation";
import { ClipLibrary, type LibraryClip, type LibraryPlayer } from "@/components/film/clip-library";
import { FilmHeader, FilmTabs } from "@/components/film/film-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { listReels } from "@/lib/film/store";
import { usedBytes } from "@/lib/film/storage";
import { loadTeamFilm } from "@/lib/film/team-film";
import { loadTeamStats } from "@/lib/stats/load";
import { createClient } from "@/lib/supabase/server";

export default async function ClipsPage({ params, searchParams }: { params: Promise<{ teamId: string }>; searchParams: Promise<{ player?: string; kind?: string; game?: string }> }) {
  const { teamId } = await params;
  const sp = await searchParams;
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

  const players = new Map<string, LibraryPlayer>();
  const clips: LibraryClip[] = [];
  const games = [...film.games].filter((g) => g.videoId && g.clips.length).sort((a, b) => a.date.localeCompare(b.date));
  for (const g of film.games) for (const p of g.log?.players ?? []) if (!players.has(p.id)) players.set(p.id, { id: p.id, jersey: String(p.jersey), name: p.name });
  for (const g of games) {
    for (const c of g.clips) clips.push({ ...c, id: `${g.id}:${c.id}`, gameId: g.id, gameName: g.name, dateLabel: g.dateLabel, videoId: g.videoId as string });
  }
  const used = usedBytes(reels.reels.map((r) => ({ mp4Status: r.mp4.status, bytes: r.bytes })));

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}`, label: team.name, fixed: true }} width="md" />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 py-5 sm:py-8">
        <FilmHeader />
        <FilmTabs teamId={teamId} current="clips" />
        {film.notReady || film.error ? (
          <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">
            {film.error ?? "Game film needs a database update (migration 0043) that has not been run yet."}
          </p>
        ) : clips.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-5 text-center text-sm text-foreground-dim">
            No clips yet. Add a YouTube link to a game on the Games tab and line up a few plays, and every highlight from it lands here.
          </p>
        ) : (
          <ClipLibrary
            teamId={teamId}
            clips={clips}
            players={[...players.values()]}
            games={games.map((g) => ({ id: g.id, label: `${g.name} · ${g.dateLabel}` }))}
            used={used}
            initial={{ player: sp.player ?? null, kind: sp.kind ?? null, game: sp.game ?? null }}
          />
        )}
      </main>
    </div>
  );
}
