import Link from "next/link";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { analyzeSeason } from "@/lib/stats/season";
import { coverage, describeSituation, isActive, parseSituation, situationGames } from "@/lib/stats/situation";
import { parseGameKeys, scopeGames } from "@/lib/stats/scope";
import { builderData, liteLineups, FOCUSES, type Focus } from "@/lib/stats/builder";
import { lineupRatings } from "@/lib/stats/quarters";
import { teamProfile } from "@/lib/stats/team-stats";
import { fix, pct, signed } from "@/lib/stats/derive";
import { playersByPeriod, teamByPeriod } from "@/lib/stats/periods";
import { Card } from "@/components/ui/card";
import { Section as LegacySection, StatTile, fmtDate } from "@/components/stats/ui";
import { Term } from "@/components/stats/term";
import { StatsTable, type StatRow } from "@/components/stats/stats-table";
import { ShotExplorer } from "@/components/stats/shot-explorer";
import { QuartersView, worstQuarter } from "@/components/stats/quarters-view";
import { LineupsView } from "@/components/stats/lineups-view";
import { LineupBuilder } from "@/components/stats/lineup-builder";
import { PeriodBox, PeriodTeamTable } from "@/components/stats/period-views";
import { SeasonChrome, normalizeTab } from "./chrome";
import { Overview } from "./overview";
import { GamesList } from "./games-list";
import { summarize } from "./game-row";
import { dlabel, side } from "./format";

export interface SeasonParams {
  tab?: string;
  q?: string;
  game?: string;
  sort?: string;
  all?: string;
  games?: string;
  p?: string;
  focus?: string;
  sit?: string;
  lead?: string;
}

/**
 * The season stats screen below the page header: brand row, section tabs, filters and the chosen tab. Pure
 * server rendering, driven only by the address, so every view can be bookmarked and shared.
 */
export function SeasonView({ base, teamName, season, sp }: { base: string; teamName: string; season: SeasonAnalysis; sp: SeasonParams }) {
  const tab = normalizeTab(sp.tab);
  const n = season.games.length;
  const situation = parseSituation(sp.sit, sp.lead);
  const sitOn = isActive(situation);
  const sitQs = `${situation.importance === "all" ? "" : `&sit=${situation.importance}`}${situation.lead === "all" ? "" : `&lead=${situation.lead}`}`;
  const gamesParam = sp.games ?? sp.game;
  const keys = parseGameKeys(gamesParam, season.games);
  const scoped = keys.length > 0;
  const inScope = scopeGames(season.games, keys);
  const view = scoped || sitOn ? analyzeSeason(situationGames(inScope, situation)) : season;
  const where = `${scoped ? (keys.length === 1 ? "this game" : `these ${keys.length} games`) : "this season"}${sitOn ? `, ${describeSituation(situation)}` : ""}`;

  const filterGames = season.games.map((g) => ({ key: g.key, label: `${side(g)} ${g.opponent} ${dlabel(g.date)}`, date: g.date ?? "", result: g.result }));
  let situationNote: string | undefined;
  if (sitOn) {
    const c = coverage(inScope, view.games);
    const untimed = inScope.filter((g) => !g.log.hasClock).length;
    situationNote = `That is ${Math.round(c.share * 100)}% of the floor time and ${c.plays} of ${c.playsAll} plays.${untimed > 0 ? ` ${untimed} ${untimed === 1 ? "game was" : "games were"} tracked without a clock, so ${untimed === 1 ? "its" : "their"} timing is estimated.` : ""}`;
  }

  const playerRows = (s: SeasonAnalysis): StatRow[] => s.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name, line: p.line, href: `${base}/players/${p.id}` }));
  const explorerPlayers = season.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name }));
  const explorerGames = season.games.map((g) => ({ id: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, opponent: g.opponent }));
  const onOffOf = (s: SeasonAnalysis) =>
    s.players
      .map((p) => ({ p, o: s.onOff[p.id] }))
      .filter((r) => r.o && r.o.netOn !== null)
      .sort((a, b) => ((b.o.netOn ?? 0) - (b.o.netOff ?? 0)) - ((a.o.netOn ?? 0) - (a.o.netOff ?? 0)));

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
    <LegacySection eyebrow="Us against everyone" title="Team profile">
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
      <p className="mt-2 px-1 text-[11px] leading-relaxed text-foreground-mute">{lead}</p>
    </LegacySection>
  );

  return (
    <main data-wide className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
      <SeasonChrome base={base} teamName={teamName} gamesTracked={n} tab={tab} gamesParam={gamesParam} situation={situation} filterGames={filterGames} selected={keys} situationNote={situationNote} />

      {tab === "overview" && <Overview season={season} base={base} teamName={teamName} />}

      {tab === "games" && (
        <section className="sx first" id="gm">
          <div className="sx-h">
            <h2>Games</h2>
            <p className="note">Tap a game for its line score and what happened, then open the game page for the score, what drove it, team numbers, box score, flow and shots.</p>
          </div>
          <GamesList games={[...season.games].reverse().map(summarize)} base={base} teamName={teamName} />
        </section>
      )}

      {tab === "periods" && (() => {
        const one = keys.length === 1 ? inScope[0] : null;
        const cols = teamByPeriod(inScope).filter((c) => c.games > 0);
        const gk = keys.join(",") || "all";
        return (
          <div className="mt-5 space-y-5">
            <QuartersView season={view} q={Math.min(4, Math.max(1, Number(sp.q) || worstQuarter(view)))} base={base} />
            <LegacySection eyebrow={one ? `${one.result} ${one.us}-${one.opp} ${one.location === "away" ? "at" : "vs"} ${one.opponent}` : "Team stats"} title="By quarter and half">
              <PeriodTeamTable key={gk} columns={cols} usName="Us" oppName={one ? one.opponent : "Them"} showModes={!one} />
            </LegacySection>
            <LegacySection eyebrow="Box score" title="Players by quarter and half">
              <PeriodBox
                key={gk}
                periods={cols.map((c) => ({
                  id: c.id,
                  label: c.label,
                  rows: playersByPeriod(inScope, c.id).map((r) => ({ ...r, href: `${base}/players/${r.id}` })),
                  team: c.us,
                  us: c.us.pts,
                  opp: c.opp.pts,
                  games: c.games,
                }))}
                usName="Us"
                oppName={one ? one.opponent : "Them"}
                modes={!one}
                untimed={inScope.some((g) => !g.log.hasClock)}
              />
            </LegacySection>
            {one && (
              <p className="text-center text-[11px] text-foreground-mute">
                <Link href={`${base}/games/${one.key}`} className="underline">Open the full game page</Link> for the replay, shot chart and lineups.
              </p>
            )}
          </div>
        );
      })()}

      {tab === "lineups" && (
        <>
          <p className="tv-only fn" style={{ marginTop: 22 }}>Lineups are hidden in Team view. Turn it off to see them.</p>
          <div className="tv-hide mt-5 space-y-5">
            <LineupsView season={view} base={base} sort={sp.sort} showAll={sp.all === "1"} scoped={scoped} keep={sitQs} />
            <LineupBuilder
              key={`${keys.join(",")}|${situation.importance}|${situation.lead}`}
              data={builderData(view.games)}
              lineups={liteLineups(lineupRatings(view.games))}
              initial={(sp.p ?? "").split(",").filter(Boolean)}
              initialFocus={(FOCUSES.some((f) => f.id === sp.focus) ? sp.focus : "balanced") as Focus}
              where={where}
            />
          </div>
        </>
      )}

      {tab === "players" && (() => {
        const onOffRows = onOffOf(view);
        return (
          <div className="mt-5 space-y-5">
            <LegacySection eyebrow={sitOn ? describeSituation(situation) : "Season"} title="Player stats">
              <StatsTable key={`${keys.join(",")}|${situation.importance}|${situation.lead}`} rows={playerRows(view)} teamRow={{ id: "team", jersey: "", name: "Team", line: view.team }} showGp />
              <p className="text-[11px] text-foreground-mute">Tap a column to sort; the Stat guide explains each one. Tap a player for their game log and shot chart.</p>
            </LegacySection>
            {sitOn && profileSection(teamProfile(view), `Team numbers for ${describeSituation(situation)} only.`)}
            {onOffRows.length > 0 && (
              <LegacySection eyebrow="Team points per 24 min" title="On and off the floor">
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
              </LegacySection>
            )}
          </div>
        );
      })()}

      {tab === "shots" && (() => {
        const shotGames = situationGames(inScope, situation);
        const allShots = shotGames.flatMap((g) => g.shots);
        return (
          <div className="mt-5">
            <LegacySection eyebrow={`${allShots.length} shots across ${shotGames.length} games${sitOn ? `, ${describeSituation(situation)}` : ""}`} title="Shot chart">
              <ShotExplorer key={`${keys.join(",")}|${situation.importance}|${situation.lead}`} shots={allShots} players={explorerPlayers} games={explorerGames} usName={teamName} oppName="Opponents" />
            </LegacySection>
          </div>
        );
      })()}
    </main>
  );
}
