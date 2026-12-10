import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTeamStats } from "@/lib/stats/load";
import { checkAgainstBox } from "@/lib/stats/validate";
import { derive, fix, pct, signed, teamRates, minutes } from "@/lib/stats/derive";
import { periodLabel, timeLabel } from "@/lib/stats/describe";
import { KILL_SHOT, killShotsOf } from "@/lib/stats/team-stats";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { Card, Eyebrow } from "@/components/ui/card";
import { GameTimeline } from "@/components/stats/game-timeline";
import { ShotExplorer } from "@/components/stats/shot-explorer";
import { PeriodBox, PeriodTeamTable } from "@/components/stats/period-views";
import { chancePoints, playersByPeriod, teamByPeriod } from "@/lib/stats/periods";
import { DroughtList } from "@/components/stats/droughts-view";
import { droughtsOf } from "@/lib/stats/droughts";
import { DeleteGame } from "@/components/stats/delete-game";
import { ResultPill, Section, StatTile, fmtDate } from "@/components/stats/ui";

export default async function GameStatsPage({ params }: { params: Promise<{ teamId: string; gameKey: string }> }) {
  const { teamId, gameKey } = await params;
  const { teamName, analyses, stored } = await loadTeamStats(teamId);
  const g = analyses.find((a) => a.key === gameKey);
  if (!g) notFound();
  const box = stored.find((s) => s.id === gameKey)?.box ?? null;
  const check = checkAgainstBox(g, box);
  const base = `/teams/${teamId}/stats`;
  const rates = teamRates(g.team, g.oppTeam);
  const ks = killShotsOf(g);
  const chance = chancePoints(g);
  const droughts = droughtsOf(g);
  const nameOf = new Map(g.log.players.map((p) => [p.id, p]));

  const cols = teamByPeriod([g]).filter((c) => c.games > 0);
  const usName = g.log.team || teamName;
  const explorerPlayers = g.log.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name }));
  const periods = g.quarters.us.length;
  const where = g.location === "away" ? "at" : g.location === "neutral" ? "vs (neutral)" : "vs";

  const compare = (label: string, us: string, opp: string) => (
    <tr key={label} className="border-t border-line">
      <th scope="row" className="py-2 text-left text-xs font-bold text-foreground-dim">{label}</th>
      <td className="px-2 py-2 text-right font-bold text-foreground">{us}</td>
      <td className="px-2 py-2 text-right text-foreground-dim">{opp}</td>
    </tr>
  );
  const du = derive(g.team);
  const dd = derive(g.oppTeam);

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader back={{ href: base, label: "Stats" }} width="wide">
        {g.gameId && (
          <HeaderLink href={`/teams/${teamId}/games/${g.gameId}`}>Game page</HeaderLink>
        )}
      </PageHeader>
      <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 py-5 sm:py-8">
        <div>
          <Eyebrow>
            {fmtDate(g.date)} - {where} {g.opponent}
            {g.overtime ? " - overtime" : ""}
          </Eyebrow>
          <div className="mt-1 flex items-center gap-3">
            <ResultPill result={g.result} className="!text-sm" />
            <h1 className="font-display text-4xl uppercase leading-none tracking-wide text-foreground tabular-nums">
              {g.us}-{g.opp}
            </h1>
          </div>
          {box && (
            <p className={`mt-2 text-xs font-semibold ${check.problems.length ? "text-danger" : "text-data-positive"}`}>
              {check.problems.length
                ? `${check.problems.length} number${check.problems.length === 1 ? "" : "s"} differ from the EasyStats box score: ${check.problems.slice(0, 3).join("; ")}`
                : `Matches the EasyStats box score on all ${check.checked} numbers checked.`}
            </p>
          )}
          {!g.log.hasClock && <p className="mt-1 text-xs text-foreground-mute">{g.timed ? "This game was tracked without a game clock, so charts follow the order of events. Player minutes come from the box score." : "This game was tracked without a game clock and no box score was added, so charts follow the order of events and there are no minutes. Re-import with the box score to add them."}</p>}
        </div>

        <Section eyebrow="Replay" title="How the game unfolded">
          <GameTimeline log={g.log} flow={g.flow} runs={g.runs} shots={g.shots} lineups={g.lineups} teamName={g.log.team || teamName} opponent={g.opponent} />
        </Section>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Biggest lead" value={`+${g.biggestLead.us}`} sub={`them +${g.biggestLead.opp}`} />
          <StatTile label="Lead changes" value={String(g.leadChanges)} sub={`${g.ties} ties`} />
          <StatTile label="Time ahead" value={g.timeAhead ? pct(g.timeAhead.us / Math.max(1, g.timeAhead.us + g.timeAhead.opp)) : "–"} sub={g.timeAhead ? "of the game" : "needs a clock"} />
          <StatTile
            label="Kill shots"
            value={`${ks.filter((k) => k.side === 0).length}-${ks.filter((k) => k.side === 1).length}`}
            sub={`${KILL_SHOT}+ runs, best ${Math.max(0, ...g.runs.filter((r) => r.side === 0).map((r) => r.pts))}-0 for us`}
          />
        </div>

        <Section eyebrow="Line score" title="By period">
          <Card className="overflow-x-auto px-4 py-2">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                  <th className="py-1.5 text-left" />
                  {Array.from({ length: periods }, (_, i) => (
                    <th key={i} className="px-2 py-1.5 text-right">{periodLabel(i + 1)}</th>
                  ))}
                  <th className="px-2 py-1.5 text-right">T</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line">
                  <th scope="row" className="py-2 text-left text-xs font-bold text-foreground">{g.log.team || teamName}</th>
                  {g.quarters.us.map((v, i) => <td key={i} className="px-2 py-2 text-right text-foreground">{v}</td>)}
                  <td className="px-2 py-2 text-right font-extrabold text-foreground">{g.us}</td>
                </tr>
                <tr className="border-t border-line">
                  <th scope="row" className="py-2 text-left text-xs font-bold text-foreground-dim">{g.opponent}</th>
                  {g.quarters.opp.map((v, i) => <td key={i} className="px-2 py-2 text-right text-foreground-dim">{v}</td>)}
                  <td className="px-2 py-2 text-right font-extrabold text-foreground-dim">{g.opp}</td>
                </tr>
              </tbody>
            </table>
          </Card>
        </Section>

        <Section eyebrow="Box score" title="Players">
          <PeriodBox
            periods={cols.map((c) => ({
              id: c.id,
              label: c.label,
              rows: playersByPeriod([g], c.id).map((r) => ({ ...r, href: `${base}/players/${r.id}` })),
              team: c.us,
              us: c.us.pts,
              opp: c.opp.pts,
              games: c.games,
            }))}
            usName={usName}
            oppName={g.opponent}
            modes={false}
            untimed={!g.log.hasClock}
          />
        </Section>

        <Section eyebrow="Team stats" title="By quarter and half">
          <PeriodTeamTable columns={cols} usName={usName} oppName={g.opponent} showModes={false} />
        </Section>

        <Section eyebrow="Head to head" title="Team comparison">
          <Card className="px-4 py-2">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                  <th className="py-1.5 text-left" />
                  <th className="px-2 py-1.5 text-right">Us</th>
                  <th className="px-2 py-1.5 text-right">Them</th>
                </tr>
              </thead>
              <tbody>
                {compare("Field goals", `${g.team.fgm}-${g.team.fga} (${pct(du.fgPct)})`, `${g.oppTeam.fgm}-${g.oppTeam.fga} (${pct(dd.fgPct)})`)}
                {compare("Threes", `${g.team.tpm}-${g.team.tpa} (${pct(du.tpPct)})`, `${g.oppTeam.tpm}-${g.oppTeam.tpa} (${pct(dd.tpPct)})`)}
                {compare("Free throws", `${g.team.ftm}-${g.team.fta}`, `${g.oppTeam.ftm}-${g.oppTeam.fta}`)}
                {compare("Effective FG%", pct(rates.us.efg, 1), pct(rates.opp.efg, 1))}
                {compare("Rebounds", `${g.team.oreb + g.team.dreb} (${g.team.oreb} off)`, `${g.oppTeam.oreb + g.oppTeam.dreb} (${g.oppTeam.oreb} off)`)}
                {compare("Turnovers", String(g.team.tov), String(g.oppTeam.tov))}
                {compare("Steals", String(g.team.stl), String(g.oppTeam.stl))}
                {compare("Assists", String(g.team.ast), String(g.oppTeam.ast))}
                {compare("2nd-chance points", String(chance.us.second), String(chance.opp.second))}
                {compare("Points off turnovers", String(chance.us.offTov), String(chance.opp.offTov))}
                {compare("Points per 100", fix(rates.us.ortg), fix(rates.opp.ortg))}
              </tbody>
            </table>
          </Card>
        </Section>

        <Section eyebrow={`${g.shots.length} shots`} title="Shot chart">
          <ShotExplorer shots={g.shots} players={explorerPlayers} games={[{ id: g.key, label: g.opponent, opponent: g.opponent }]} lock={{ games: true }} initial={{ games: [g.key] }} usName={usName} oppName={g.opponent} />
        </Section>

        {g.lineups.length > 0 && (
          <Section eyebrow="Five-man groups" title="Lineups">
            <Card className="divide-y divide-line">
              {[...g.lineups].sort((a, b) => b.sec - a.sec).slice(0, 8).map((l) => {
                const net = l.pf - l.pa;
                return (
                  <div key={l.key} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold leading-snug text-foreground">{l.players.map((id) => nameOf.get(id)?.name ?? id).join(", ")}</p>
                      <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                        {g.timed ? `${minutes(l.sec)} min - ` : ""}{l.pf}-{l.pa}
                      </p>
                    </div>
                    <p className={`font-display text-xl tabular-nums ${net > 0 ? "text-data-positive" : net < 0 ? "text-danger" : "text-foreground-mute"}`}>{signed(net)}</p>
                  </div>
                );
              })}
            </Card>
          </Section>
        )}

        {droughts.length > 0 && (
          <Section eyebrow="Three minutes or more without a point" title="Stagnant stretches">
            <Card>
              <DroughtList droughts={droughts} names={new Map(g.log.players.map((p) => [p.id, p]))} />
            </Card>
          </Section>
        )}

        {g.runs.length > 0 && (
          <Section eyebrow="Unanswered scoring" title="Runs">
            <Card className="divide-y divide-line">
              {[...g.runs].sort((a, b) => b.pts - a.pts).slice(0, 6).map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <p className="font-bold text-foreground">
                    {r.side === 0 ? g.log.team || teamName : g.opponent} {r.pts}-0
                    {r.pts >= KILL_SHOT && (
                      <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-[10px] font-extrabold uppercase tracking-wide text-on-accent">Kill shot</span>
                    )}
                  </p>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                    {timeLabel(g.log, g.flow[r.to])}
                  </p>
                </div>
              ))}
            </Card>
          </Section>
        )}

        <div className="pt-2">
          <DeleteGame teamId={teamId} id={g.key} />
          <p className="mt-2 text-center text-[11px] text-foreground-mute">
            <Link href={`${base}/import`} className="underline">Import</Link> the same file again any time.
          </p>
        </div>
      </main>
    </div>
  );
}
