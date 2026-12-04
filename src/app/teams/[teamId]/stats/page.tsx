import Link from "next/link";
import { loadTeamStats } from "@/lib/stats/load";
import { NOT_READY } from "@/lib/stats/store";
import { seasonInsights } from "@/lib/stats/insights";
import { seasonLineups } from "@/lib/stats/season";
import { derive, fix, pct, signed, teamRates, minutes } from "@/lib/stats/derive";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardLink, Eyebrow } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { StatsTable, type StatRow } from "@/components/stats/stats-table";
import { ShotExplorer } from "@/components/stats/shot-explorer";
import { NotReady, ResultPill, Section, Spark, StatTile, TabLinks, fmtDate } from "@/components/stats/ui";

const TABS = ["overview", "players", "games", "shots"] as const;
type Tab = (typeof TABS)[number];
const LABELS: Record<Tab, string> = { overview: "Overview", players: "Players", games: "Games", shots: "Shot chart" };

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ teamId }, sp] = await Promise.all([params, searchParams]);
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "overview";
  const { teamName, load, season } = await loadTeamStats(teamId);
  const base = `/teams/${teamId}/stats`;
  const n = season.games.length;

  const header = (
    <PageHeader back={{ href: `/teams/${teamId}`, label: teamName }} width="wide">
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

  const rates = teamRates(season.team, season.oppTeam);
  const insights = seasonInsights(season);
  const nameOf = new Map(season.players.map((p) => [p.id, p]));
  const players: StatRow[] = season.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name, line: p.line, href: `${base}/players/${p.id}` }));
  const explorerPlayers = season.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name }));
  const explorerGames = season.games.map((g) => ({ id: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, opponent: g.opponent }));
  const allShots = season.games.flatMap((g) => g.shots);
  const lineups = seasonLineups(season.games).slice(0, 8);
  const onOffRows = season.players
    .map((p) => ({ p, o: season.onOff[p.id] }))
    .filter((r) => r.o && r.o.netOn !== null)
    .sort((a, b) => ((b.o.netOn ?? 0) - (b.o.netOff ?? 0)) - ((a.o.netOn ?? 0) - (a.o.netOff ?? 0)));

  const factor = (label: string, us: string, opp: string, better: boolean | null) => (
    <tr key={label} className="border-t border-line">
      <th scope="row" className="py-2 pr-3 text-left text-xs font-bold text-foreground-dim">{label}</th>
      <td className={`px-2 py-2 text-right tabular-nums ${better === true ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>{us}</td>
      <td className={`px-2 py-2 text-right tabular-nums ${better === false ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>{opp}</td>
    </tr>
  );
  const cmp = (a: number | null, b: number | null, high = true) => (a === null || b === null || a === b ? null : high ? a > b : a < b);

  return (
    <div className="flex flex-1 flex-col">
      {header}
      <main data-wide className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 py-5 sm:py-8">
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <h1 className="font-display text-3xl uppercase leading-none tracking-wide text-foreground">Stats</h1>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-foreground-mute">{n} {n === 1 ? "game" : "games"} tracked</p>
          </div>
          <TabLinks active={tab} tabs={TABS.map((t) => ({ key: t, label: LABELS[t], href: t === "overview" ? base : `${base}?tab=${t}` }))} />
        </div>

        {tab === "overview" && (
          <>
            <Card className="p-4">
              <Eyebrow>Season</Eyebrow>
              <div className="mt-1 flex items-baseline gap-3">
                <p className="font-display text-5xl leading-none text-foreground tabular-nums">
                  {season.record.w}-{season.record.l}
                  {season.record.t ? `-${season.record.t}` : ""}
                </p>
                <p className="text-sm font-bold text-foreground-dim">
                  {season.pf} for, {season.pa} against
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatTile label="Points" value={fix(season.pf / n)} sub="per game" />
                <StatTile label="Allowed" value={fix(season.pa / n)} sub="per game" />
                <StatTile label="Margin" value={signed(Math.round(((season.pf - season.pa) / n) * 10) / 10)} sub="per game" />
                <StatTile label="Close games" value={`${season.close.w}-${season.close.l}`} sub="within 5" />
              </div>
            </Card>

            {insights.length > 0 && (
              <Section eyebrow="What the numbers say" title="Takeaways">
                <Card className="divide-y divide-line">
                  {insights.map((i) => (
                    <div key={i.tag} className="px-4 py-3">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-accent">{i.tag}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-foreground">{i.text}</p>
                    </div>
                  ))}
                </Card>
              </Section>
            )}

            <Section eyebrow="Games" title="Results">
              <div className="space-y-2">
                {[...season.games].reverse().map((g) => (
                  <CardLink key={g.key} href={`${base}/games/${g.key}`} className="flex items-center gap-3 p-3.5">
                    <ResultPill result={g.result} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-extrabold text-foreground">
                        {g.location === "away" ? "@" : "vs"} {g.opponent}
                        {g.overtime ? " (OT)" : ""}
                      </p>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                        {fmtDate(g.date)} - biggest lead +{g.biggestLead.us} - {g.leadChanges} lead changes
                      </p>
                    </div>
                    <Spark flow={g.flow} />
                    <p className="font-display text-xl leading-none text-foreground tabular-nums">
                      {g.us}-{g.opp}
                    </p>
                  </CardLink>
                ))}
              </div>
            </Section>

            <Section eyebrow="Us against everyone" title="Four factors">
              <Card className="px-4 py-2">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                      <th className="py-1.5 text-left" />
                      <th className="px-2 py-1.5 text-right">Us</th>
                      <th className="px-2 py-1.5 text-right">Them</th>
                    </tr>
                  </thead>
                  <tbody>
                    {factor("Effective FG%", pct(rates.us.efg, 1), pct(rates.opp.efg, 1), cmp(rates.us.efg, rates.opp.efg))}
                    {factor("Turnover rate", pct(rates.us.tovPct, 1), pct(rates.opp.tovPct, 1), cmp(rates.us.tovPct, rates.opp.tovPct, false))}
                    {factor("Offensive reb%", pct(rates.us.orbPct, 1), pct(rates.opp.orbPct, 1), cmp(rates.us.orbPct, rates.opp.orbPct))}
                    {factor("Free throw rate", pct(rates.us.ftRate, 1), pct(rates.opp.ftRate, 1), cmp(rates.us.ftRate, rates.opp.ftRate))}
                    {factor("Points per 100", fix(rates.us.ortg), fix(rates.opp.ortg), cmp(rates.us.ortg, rates.opp.ortg))}
                  </tbody>
                </table>
              </Card>
            </Section>

            <Section eyebrow="Points by period" title="Quarters">
              <Card className="overflow-x-auto px-4 py-2">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                      <th className="py-1.5 text-left">Avg</th>
                      {season.quarterAvg.us.map((_, q) => (
                        <th key={q} className="px-2 py-1.5 text-right">Q{q + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 text-left text-xs font-bold text-foreground-dim">Us</th>
                      {season.quarterAvg.us.map((v, q) => (
                        <td key={q} className="px-2 py-2 text-right font-bold text-foreground">{fix(v)}</td>
                      ))}
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 text-left text-xs font-bold text-foreground-dim">Them</th>
                      {season.quarterAvg.opp.map((v, q) => (
                        <td key={q} className="px-2 py-2 text-right text-foreground-dim">{fix(v)}</td>
                      ))}
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 text-left text-xs font-bold text-foreground-dim">Net</th>
                      {season.quarterAvg.us.map((v, q) => {
                        const d = v - season.quarterAvg.opp[q];
                        return (
                          <td key={q} className={`px-2 py-2 text-right font-extrabold ${d > 0 ? "text-data-positive" : d < 0 ? "text-danger" : "text-foreground-mute"}`}>
                            {d > 0 ? "+" : ""}
                            {fix(d)}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </Card>
            </Section>
          </>
        )}

        {tab === "players" && (
          <>
            <Section eyebrow="Season" title="Player stats">
              <StatsTable rows={players} teamRow={{ id: "team", jersey: "", name: "Team", line: season.team }} showGp />
              <p className="text-[11px] text-foreground-mute">Tap a column to sort. Tap a player for their game log and shot chart.</p>
            </Section>

            {onOffRows.length > 0 && (
              <Section eyebrow="Team points per 24 min" title="On and off the floor">
                <Card className="overflow-x-auto px-4 py-2">
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                        <th className="py-1.5 text-left">Player</th>
                        <th className="px-2 py-1.5 text-right">Net on</th>
                        <th className="px-2 py-1.5 text-right">Net off</th>
                        <th className="px-2 py-1.5 text-right">Swing</th>
                      </tr>
                    </thead>
                    <tbody>
                      {onOffRows.map(({ p, o }) => {
                        const swing = o.netOff === null ? null : (o.netOn ?? 0) - o.netOff;
                        return (
                          <tr key={p.id} className="border-t border-line">
                            <th scope="row" className="py-2 text-left text-xs font-bold text-foreground">
                              <Link href={`${base}/players/${p.id}`} className="hover:text-accent">#{p.jersey} {p.name}</Link>
                            </th>
                            <td className="px-2 py-2 text-right text-foreground-dim">{o.netOn === null ? "–" : signed(Math.round(o.netOn * 10) / 10)}</td>
                            <td className="px-2 py-2 text-right text-foreground-dim">{o.netOff === null ? "–" : signed(Math.round(o.netOff * 10) / 10)}</td>
                            <td className={`px-2 py-2 text-right font-extrabold ${swing === null ? "text-foreground-mute" : swing > 0 ? "text-data-positive" : swing < 0 ? "text-danger" : "text-foreground-mute"}`}>
                              {swing === null ? "–" : signed(Math.round(swing * 10) / 10)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Card>
                <p className="text-[11px] text-foreground-mute">Only games tracked with a clock count. A big swing means the team does better with that player on the floor.</p>
              </Section>
            )}

            {lineups.length > 0 && (
              <Section eyebrow="Five-man groups" title="Lineups">
                <Card className="divide-y divide-line">
                  {lineups.map((l) => {
                    const net = l.pf - l.pa;
                    return (
                      <div key={l.key} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold leading-snug text-foreground">
                            {l.players.map((id) => nameOf.get(id)?.name ?? id).join(", ")}
                          </p>
                          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                            {minutes(l.sec)} min - {l.pf}-{l.pa}
                          </p>
                        </div>
                        <p className={`font-display text-xl tabular-nums ${net > 0 ? "text-data-positive" : net < 0 ? "text-danger" : "text-foreground-mute"}`}>{signed(net)}</p>
                      </div>
                    );
                  })}
                </Card>
              </Section>
            )}
          </>
        )}

        {tab === "games" && (
          <Section eyebrow="Every game" title="Game by game">
            <Card className="overflow-x-auto px-4 py-2">
              <table className="w-full min-w-[34rem] text-sm tabular-nums">
                <thead>
                  <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                    <th className="py-1.5 text-left">Game</th>
                    <th className="px-2 py-1.5 text-right">Score</th>
                    <th className="px-2 py-1.5 text-right">FG%</th>
                    <th className="px-2 py-1.5 text-right">3P%</th>
                    <th className="px-2 py-1.5 text-right">eFG%</th>
                    <th className="px-2 py-1.5 text-right">REB</th>
                    <th className="px-2 py-1.5 text-right">AST</th>
                    <th className="px-2 py-1.5 text-right">TO</th>
                  </tr>
                </thead>
                <tbody>
                  {season.games.map((g) => {
                    const d = derive(g.team);
                    return (
                      <tr key={g.key} className="border-t border-line">
                        <th scope="row" className="py-2 text-left">
                          <Link href={`${base}/games/${g.key}`} className="flex items-center gap-2 hover:text-accent">
                            <ResultPill result={g.result} />
                            <span className="text-xs font-bold text-foreground">
                              {g.location === "away" ? "@" : "vs"} {g.opponent}
                              <span className="block text-[10px] font-semibold uppercase tracking-wide text-foreground-mute">{fmtDate(g.date)}</span>
                            </span>
                          </Link>
                        </th>
                        <td className="px-2 py-2 text-right font-bold text-foreground">{g.us}-{g.opp}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{pct(d.fgPct)}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{pct(d.tpPct)}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{pct(d.efg)}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{g.team.oreb + g.team.dreb}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{g.team.ast}</td>
                        <td className="px-2 py-2 text-right text-foreground-dim">{g.team.tov}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </Section>
        )}

        {tab === "shots" && (
          <Section eyebrow={`${allShots.length} shots across ${n} games`} title="Shot chart">
            <ShotExplorer shots={allShots} players={explorerPlayers} games={explorerGames} />
          </Section>
        )}
      </main>
    </div>
  );
}
