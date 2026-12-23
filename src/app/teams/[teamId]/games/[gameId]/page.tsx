import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GameConferenceToggle } from "@/components/game-conference-toggle";
import { GameResultForm } from "@/components/game-result-form";
import type { Game } from "@/lib/basketball/games";
import { PageHeader } from "@/components/ui/page-header";

export default async function GameDetailPage({
  params,
}: {
  params: Promise<{ teamId: string; gameId: string }>;
}) {
  const { teamId, gameId } = await params;
  const supabase = await createClient();

  const cols = "id, opponent, is_tbd, game_date, game_time, location, tournament_note, team_score, opponent_score, notes";
  const [{ data: { user } }, withFlag] = await Promise.all([
    supabase.auth.getUser(),
    supabase.schema("hoops").from("games").select(`${cols}, is_conference`).eq("id", gameId).eq("team_id", teamId).maybeSingle(),
  ]);
  // Until migration 0041 is run the column does not exist; fall back so the page still loads.
  const plain = withFlag.error ? await supabase.schema("hoops").from("games").select(cols).eq("id", gameId).eq("team_id", teamId).maybeSingle() : null;
  const game = (plain ? plain.data : withFlag.data) as (Game & { is_conference?: boolean }) | null;
  const hasFlag = !withFlag.error;

  if (!user) redirect("/login");
  if (!game) notFound();

  const dateLabel = new Date(game.game_date + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: `/teams/${teamId}/games`, label: "Games" }} width="md" />

      <main className="mx-auto w-full max-w-md flex-1 px-4 py-5 sm:py-8">
        <div className="mb-5">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">
            {game.location === "home" ? "Home" : game.location === "away" ? "Away" : "Neutral"} ·{" "}
            {dateLabel}
            {game.game_time ? ` · ${game.game_time}` : ""}
          </p>
          <h1 className="font-display mt-1.5 text-3xl uppercase leading-none tracking-wide text-foreground">
            {game.is_tbd ? "TBA" : game.opponent}
            {game.is_conference ? "*" : ""}
          </h1>
          {game.tournament_note && (
            <p className="mt-1.5 text-xs text-foreground-dim">{game.tournament_note}</p>
          )}
        </div>

        {hasFlag && <GameConferenceToggle teamId={teamId} gameId={game.id} initial={!!game.is_conference} />}

        <a
          href={`/teams/${teamId}/games/${game.id}/film`}
          className="mb-5 block rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
        >
          <span className="block text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Game film</span>
          <span className="mt-0.5 block text-sm font-bold text-foreground">Player highlight clips</span>
          <span className="block text-xs text-foreground-dim">Add the YouTube link, line up the plays, and send each player their clips.</span>
        </a>

        <GameResultForm
          teamId={teamId}
          gameId={game.id}
          initialTeamScore={game.team_score}
          initialOpponentScore={game.opponent_score}
          initialNotes={game.notes}
        />
      </main>
    </div>
  );
}
