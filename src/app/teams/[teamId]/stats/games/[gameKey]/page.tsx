import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTeamStats } from "@/lib/stats/load";
import { checkAgainstBox } from "@/lib/stats/validate";
import { droughtsOf } from "@/lib/stats/droughts";
import { closingOf } from "@/lib/stats/closing";
import { KILL_SHOT, killShotsOf } from "@/lib/stats/team-stats";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { headerLinkClass } from "@/components/ui/header-link-class";
import { DeleteGame } from "@/components/stats/delete-game";
import { fmtDate } from "@/components/stats/ui";
import { GameView } from "@/components/stats/game/game-view";
import type { GameData } from "@/components/stats/game/model";

export default async function GameStatsPage({ params }: { params: Promise<{ teamId: string; gameKey: string }> }) {
  const { teamId, gameKey } = await params;
  const { teamName, analyses, stored } = await loadTeamStats(teamId);
  const g = analyses.find((a) => a.key === gameKey);
  if (!g) notFound();
  const box = stored.find((s) => s.id === gameKey)?.box ?? null;
  const check = checkAgainstBox(g, box);
  const base = `/teams/${teamId}/stats`;
  const usName = g.log.team || teamName;
  const where = g.location === "away" ? "at" : g.location === "neutral" ? "vs (neutral)" : "vs";
  const ks = killShotsOf(g);

  const data: GameData = {
    log: g.log,
    flow: g.flow,
    runs: g.runs,
    shots: g.shots,
    droughts: droughtsOf(g),
    usName,
    oppName: g.opponent,
    players: g.log.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name, href: `${base}/players/${p.id}` })),
    lineSec: g.timed && !g.log.hasClock ? Object.fromEntries(Object.entries(g.lines).map(([id, l]) => [id, l.sec])) : null,
    eyebrow: `${fmtDate(g.date)} - ${where} ${g.opponent}${g.overtime ? " - overtime" : ""}`,
    trust: box
      ? check.problems.length
        ? { ok: false, text: `${check.problems.length} number${check.problems.length === 1 ? "" : "s"} differ from the EasyStats box score: ${check.problems.slice(0, 3).join("; ")}` }
        : { ok: true, text: `Matches the EasyStats box score on all ${check.checked} numbers checked.` }
      : null,
    note: g.log.hasClock
      ? null
      : g.timed
        ? "This game was tracked without a game clock, so charts follow the order of events. Player minutes come from the box score."
        : "This game was tracked without a game clock and no box score was added, so charts follow the order of events and there are no minutes. Re-import with the box score to add them.",
    closing: closingOf(g),
    facts: {
      biggestLead: g.biggestLead,
      leadChanges: g.leadChanges,
      ties: g.ties,
      timeAhead: g.timeAhead,
      kills: { us: ks.filter((k) => k.side === 0).length, opp: ks.filter((k) => k.side === 1).length },
      killShot: KILL_SHOT,
    },
  };

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: base, label: "Stats" }} width="wide">
        {g.gameId && (
          <a href={`/teams/${teamId}/games/${g.gameId}/film`} className={headerLinkClass("accent")}>
            Film
          </a>
        )}
        {g.gameId && <HeaderLink href={`/teams/${teamId}/games/${g.gameId}`}>Game page</HeaderLink>}
      </PageHeader>
      <GameView data={data} teamName={teamName}>
        <div className="pt-8">
          <DeleteGame teamId={teamId} id={g.key} />
          <p className="mt-2 text-center text-[11px] text-foreground-mute">
            <Link href={`${base}/import`} className="underline">Import</Link> the same file again any time.
          </p>
        </div>
      </GameView>
    </div>
  );
}
