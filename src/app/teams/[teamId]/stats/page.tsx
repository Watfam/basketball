import Link from "next/link";
import { loadTeamStats } from "@/lib/stats/load";
import { NOT_READY } from "@/lib/stats/store";
import { seasonInsights } from "@/lib/stats/insights";
import { KILL_SHOT, killShots, teamProfile } from "@/lib/stats/team-stats";
import { derive, fix, pct, signed } from "@/lib/stats/derive";
import { PageHeader, HeaderLink } from "@/components/ui/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardLink, Eyebrow } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { StatsTable, type StatRow } from "@/components/stats/stats-table";
import { ShotExplorer } from "@/components/stats/shot-explorer";
import { QuartersView, worstQuarter } from "@/components/stats/quarters-view";
import { LineupsView } from "@/components/stats/lineups-view";
import { LineupBuilder } from "@/components/stats/lineup-builder";
import { GameFilter } from "@/components/stats/game-filter";
import { SituationFilter } from "@/components/stats/situation-filter";
import { analyzeSeason, type SeasonAnalysis } from "@/lib/stats/season";
import { coverage, describeSituation, isActive, parseSituation, situationGames } from "@/lib/stats/situation";
import { parseGameKeys, scopeGames } from "@/lib/stats/scope";
import { builderData, liteLineups, FOCUSES, type Focus } from "@/lib/stats/builder";
import { lineupRatings } from "@/lib/stats/quarters";
import { NotReady, ResultPill, Section, Spark, StatTile, TabLinks, fmtDate } from "@/components/stats/ui";
import { Term } from "@/components/stats/term";
import { PeriodBox, PeriodTeamTable } from "@/components/stats/period-views";
import { playersByPeriod, teamByPeriod } from "@/lib/stats/periods";

const TABS = ["overview", "quarters", "periods", "lineups", "builder", "players", "games", "shots"] as const;
type Tab = (typeof TABS)[number];
const LABELS: Record<Tab, string> = { overview: "Overview", quarters: "Quarters", periods: "By period", lineups: "Lineups", builder: "Lineup builder", players: "Players", games: "Games", shots: "Shot chart" };

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ tab?: string; q?: string; game?: string; sort?: string; all?: string; games?: string; p?: string; focus?: string; sit?: string; lead?: string }>;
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

  const situation = parseSituation(sp.sit, sp.lead);
  const sitOn = isActive(situation);
  const sitQs = `${situation.importance === "all" ? "" : `&sit=${situation.importance}`}${situation.lead === "all" ? "" : `&lead=${situation.lead}`}`;
  const insights = seasonInsights(season);
  const kills = killShots(season.games);
  const profile = teamProfile(season);
  const playerRows = (s: SeasonAnalysis): StatRow[] => s.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name, line: p.line, href: `${base}/players/${p.id}` }));
  const explorerPlayers = season.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name }));
  const explorerGames = season.games.map((g) => ({ id: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, opponent: g.opponent }));
  const shotGames = situationGames(season.games, situation);
  const allShots = shotGames.flatMap((g) => g.shots);
  const onOffOf = (s: SeasonAnalysis) =>
    s.players
      .map((p) => ({ p, o: s.onOff[p.id] }))
      .filter((r) => r.o && r.o.netOn !== null)
      .sort((a, b) => ((b.o.netOn ?? 0) - (b.o.netOff ?? 0)) - ((a.o.netOn ?? 0) - (a.o.netOff ?? 0)));
  const gameFilterFor = (keys: string[]) => (
    <GameFilter
      games={season.games.map((g) => ({ key: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, date: g.date ?? "", result: g.result }))}
      selected={keys}
      path={base}
    />
  );
  const situationFilterFor = (scope: typeof season.games, filtered: typeof season.games) => {
    const c = coverage(scope, filtered);
    const untimed = scope.filter((g) => !g.log.hasClock).length;
    const summary = sitOn
      ? `That is ${Math.round(c.share * 100)}% of the floor time and ${c.plays} of ${c.playsAll} plays.${untimed > 0 ? ` ${untimed} ${untimed === 1 ? "game was" : "games were"} tracked without a clock, so ${untimed === 1 ? "its" : "their"} timing is estimated and minutes are not counted.` : ""}`
      : undefined;
    return <SituationFilter situation={situation} path={base} tab={tab} summary={summary} />;
  };

  const TERM_FOR: Record<string, string> = { sc: "secondchance", pot: "offtov", ortg: "ortg", efg: "efg", tov: "tovpct", orb: "orbpct", ftr: "ftr", p3r: "p3r", p3: "tppct", p2: "p2", ft: "ftpct", ast: "astrate", stl: "stlrate", blk: "blkrate" };
  const factor = (label: string, us: string, opp: string, better: boolean | null, key?: string) => (
    <tr key={label} className="border-t border-line">
      <th scope="row" className="py-2 pr-3 text-left text-xs font-bold text-foreground-dim">{key && TERM_FOR[key] ? <Term k={TERM_FOR[key]}>{label}</Term> : label}</th>
      <td className={`px-2 py-2 text-right tabular-nums ${better === true ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>{us}</td>
      <td className={`px-2 py-2 text-right tabular-nums ${better === false ? "font-extrabold text-foreground" : "text-foreground-dim"}`}>{opp}</td>
    </tr>
  );
  const cmp = (a: number | null, b: number | null, high = true) => (a === null || b === null || a === b ? null : high ? a > b : a < b);

  const profileSection = (prof: ReturnType<typeof teamProfile>, lead: string) => (
      <Section eyebrow="Us against everyone" title="Team profile">
        <div className="grid grid-cols-3 gap-2">
          <StatTile term="pace" label="Pace" value={prof.pace === null ? "-" : fix(prof.pace)} sub="possessions per 24 min" />
          <StatTile term="net" label="Net rating" value={prof.net === null ? "-" : signed(Math.round(prof.net * 10) / 10)} sub="points per 100" />
          <StatTile term="pythag" label="Pythagorean" value={prof.pythag === null ? "-" : pct(prof.pythag)} sub="expected win %" />
        </div>
        <Card className="mt-2 px-4 py-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                <th className="py-1.5 text-left" />
                <th className="px-2 py-1.5 text-right">Us</th>
                <th className="px-2 py-1.5 text-right">Them</th>
              </tr>
            </thead>
            <tbody>
              {prof.rows.map((r) => {
                const f = (v: number | null) => (r.kind === "pct" ? pct(v, 1) : fix(v));
                return factor(r.label, f(r.us), f(r.opp), r.good === null ? null : cmp(r.us, r.opp, r.good === "high"), r.key);
              })}
            </tbody>
          </table>
        </Card>
        <p className="mt-2 px-1 text-[11px] leading-relaxed text-foreground-mute">
          {lead} KenPom adjusts for opponent strength and schedule luck, which needs every team in the league, so those two are not shown here. Pythagorean win % is the same points-for versus points-against formula KenPom uses (exponent 11.5); with this few games, treat it as a rough read. EasyStats does not log opponent assists, so that cell is blank.
        </p>
      </Section>
  );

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
                <StatTile term="margin" label="Margin" value={signed(Math.round(((season.pf - season.pa) / n) * 10) / 10)} sub="per game" />
                <StatTile term="close" label="Close games" value={`${season.close.w}-${season.close.l}`} sub="within 5" />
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

            <Section eyebrow={`Runs of ${KILL_SHOT}+ unanswered points`} title="Kill shots">
              <Card className="px-4 py-3">
                <div className="grid grid-cols-3 gap-2">
                  <StatTile term="killshot" label="Ours" value={String(kills.for)} sub={kills.best.for ? `best ${kills.best.for}-0` : "none yet"} />
                  <StatTile label="Against us" value={String(kills.against)} sub={kills.best.against ? `worst ${kills.best.against}-0` : "none yet"} />
                  <StatTile label="Net" value={signed(kills.for - kills.against)} sub={`in ${kills.gamesWith} of ${n} games`} />
                </div>
                {kills.list.length > 0 ? (
                  <ul className="mt-3 divide-y divide-line border-t border-line">
                    {kills.list.map((k, i) => (
                      <li key={i}>
                        <Link href={`${base}/games/${k.gameKey}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <span className={`font-extrabold ${k.side === 0 ? "text-data-positive" : "text-danger"}`}>
                            {k.side === 0 ? "Us" : k.opponent} {k.pts}-0
                          </span>
                          <span className="min-w-0 flex-1 truncate text-right text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                            {k.opponent} {fmtDate(k.date)} - {k.when} - {k.from[0]}-{k.from[1]} to {k.to[0]}-{k.to[1]}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-foreground-dim">No run of {KILL_SHOT} straight points yet, by either team.</p>
                )}
              </Card>
            </Section>

            {profileSection(profile, `Raw numbers from the ${n} ${n === 1 ? "game" : "games"} tracked.`)}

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

        {tab === "quarters" && (
          <QuartersView season={season} q={Math.min(4, Math.max(1, Number(sp.q) || worstQuarter(season)))} base={base} />
        )}

        {tab === "periods" && (() => {
          const one = season.games.find((g) => g.key === sp.game);
          const scope = one ? [one] : season.games;
          const cols = teamByPeriod(scope).filter((c) => c.games > 0);
          const pill = (active: boolean) =>
            `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold ${active ? "border-foreground bg-foreground text-background" : "border-line bg-surface text-foreground-dim hover:bg-raised"}`;
          return (
            <>
              <div className="-mx-4 overflow-x-auto px-4" role="group" aria-label="Which games">
                <div className="flex gap-2">
                  <Link href={`${base}?tab=periods`} className={pill(!one)}>All games</Link>
                  {[...season.games].reverse().map((g) => (
                    <Link key={g.key} href={`${base}?tab=periods&game=${encodeURIComponent(g.key)}`} className={pill(one?.key === g.key)}>
                      {g.location === "away" ? "@" : "vs"} {g.opponent} {fmtDate(g.date)}
                    </Link>
                  ))}
                </div>
              </div>
              <Section eyebrow={one ? `${one.result} ${one.us}-${one.opp} ${one.location === "away" ? "at" : "vs"} ${one.opponent}` : "Team stats"} title="By quarter and half">
                <PeriodTeamTable key={sp.game ?? "all"} columns={cols} usName="Us" oppName={one ? one.opponent : "Them"} showModes={!one} />
              </Section>
              <Section eyebrow="Box score" title="Players by quarter and half">
                <PeriodBox
                  key={sp.game ?? "all"}
                  periods={cols.map((c) => ({
                    id: c.id,
                    label: c.label,
                    rows: playersByPeriod(scope, c.id).map((r) => ({ ...r, href: `${base}/players/${r.id}` })),
                    team: c.us,
                    us: c.us.pts,
                    opp: c.opp.pts,
                    games: c.games,
                  }))}
                  usName="Us"
                  oppName={one ? one.opponent : "Them"}
                  modes={!one}
                  untimed={scope.some((g) => !g.log.hasClock)}
                />
              </Section>
              {one && (
                <p className="text-center text-[11px] text-foreground-mute">
                  <Link href={`${base}/games/${one.key}`} className="underline">Open the full game page</Link> for the replay, shot chart and lineups.
                </p>
              )}
            </>
          );
        })()}

        {(tab === "lineups" || tab === "builder" || tab === "players") && (() => {
          const keys = parseGameKeys(sp.games, season.games);
          const scoped = keys.length > 0;
          const inScope = scopeGames(season.games, keys);
          const view = scoped || sitOn ? analyzeSeason(situationGames(inScope, situation)) : season;
          const where = `${scoped ? (keys.length === 1 ? "this game" : `these ${keys.length} games`) : "this season"}${sitOn ? `, ${describeSituation(situation)}` : ""}`;
          const filters = (
            <div className="space-y-4">
              {gameFilterFor(keys)}
              {situationFilterFor(inScope, view.games)}
            </div>
          );
          if (tab === "lineups") {
            return (
              <>
                {filters}
                <LineupsView season={view} base={base} sort={sp.sort} showAll={sp.all === "1"} scoped={scoped} keep={sitQs} />
              </>
            );
          }
          if (tab === "players") {
            const onOffRows = onOffOf(view);
            return (
              <>
                {filters}
                <Section eyebrow={sitOn ? describeSituation(situation) : "Season"} title="Player stats">
                  <StatsTable key={`${keys.join(",")}|${situation.importance}|${situation.lead}`} rows={playerRows(view)} teamRow={{ id: "team", jersey: "", name: "Team", line: view.team }} showGp />
                  <p className="text-[11px] text-foreground-mute">Tap a column to sort; the Stat guide explains each one. Tap a player for their game log and shot chart.</p>
                </Section>

                {sitOn && profileSection(teamProfile(view), `Team numbers for ${describeSituation(situation)} only.`)}

                {onOffRows.length > 0 && (
                  <Section eyebrow="Team points per 24 min" title="On and off the floor">
                    <Card className="overflow-x-auto px-4 py-2">
                      <table className="w-full text-sm tabular-nums">
                        <thead>
                          <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                            <th className="py-1.5 text-left">Player</th>
                            <th className="px-2 py-1.5 text-right"><Term k="swing">Net on</Term></th>
                            <th className="px-2 py-1.5 text-right"><Term k="swing">Net off</Term></th>
                            <th className="px-2 py-1.5 text-right"><Term k="swing">Swing</Term></th>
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

                <p className="text-center text-[11px] text-foreground-mute">
                  Five-man groups and pairs are on the <Link href={`${base}?tab=lineups${sitQs}`} className="underline">Lineups tab</Link>.
                </p>
              </>
            );
          }
          const data = builderData(view.games);
          const focus: Focus = FOCUSES.some((f) => f.id === sp.focus) ? (sp.focus as Focus) : "balanced";
          return (
            <>
              {filters}
              <LineupBuilder
                key={`${keys.join(",")}|${situation.importance}|${situation.lead}`}
                data={data}
                lineups={liteLineups(lineupRatings(view.games))}
                initial={(sp.p ?? "").split(",").filter(Boolean)}
                initialFocus={focus}
                where={where}
              />
            </>
          );
        })()}

        {tab === "games" && (
          <Section eyebrow="Every game" title="Game by game">
            <Card className="overflow-x-auto px-4 py-2">
              <table className="w-full min-w-[34rem] text-sm tabular-nums">
                <thead>
                  <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                    <th className="py-1.5 text-left">Game</th>
                    <th className="px-2 py-1.5 text-right">Score</th>
                    <th className="px-2 py-1.5 text-right"><Term k="fgpct">FG%</Term></th>
                    <th className="px-2 py-1.5 text-right"><Term k="tppct">3P%</Term></th>
                    <th className="px-2 py-1.5 text-right"><Term k="efg">eFG%</Term></th>
                    <th className="px-2 py-1.5 text-right"><Term k="reb">REB</Term></th>
                    <th className="px-2 py-1.5 text-right"><Term k="ast">AST</Term></th>
                    <th className="px-2 py-1.5 text-right"><Term k="tov">TO</Term></th>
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
          <Section eyebrow={`${allShots.length} shots across ${n} games${sitOn ? `, ${describeSituation(situation)}` : ""}`} title="Shot chart">
            <div className="mb-4">{situationFilterFor(season.games, shotGames)}</div>
            <ShotExplorer key={`${situation.importance}|${situation.lead}`} shots={allShots} players={explorerPlayers} games={explorerGames} usName={teamName} oppName="Opponents" />
          </Section>
        )}
      </main>
    </div>
  );
}
