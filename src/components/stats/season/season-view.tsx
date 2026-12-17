import Link from "next/link";
import type { StatLine } from "@/lib/stats/game";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { analyzeSeason } from "@/lib/stats/season";
import { coverage, describeSituation, isActive, parseSituation, situationGames } from "@/lib/stats/situation";
import { parseGameKeys, scopeGames } from "@/lib/stats/scope";
import { FOCUSES, type Focus } from "@/lib/stats/builder";
import { teamProfile } from "@/lib/stats/team-stats";
import { fix, pct, signed } from "@/lib/stats/derive";
import { playersByPeriod, teamByPeriod } from "@/lib/stats/periods";
import { fmtDate } from "@/components/stats/ui";
import { Term } from "@/components/stats/term";
import { ftSplit, luckCounts, rematches, usageMap } from "@/lib/stats/extras";
import { ShotsView } from "./shots-view";
import { AtTheLine, RematchCompare, UsageScatter } from "./extras";
import { ShotLuck } from "./shot-luck";
import { PeriodsView } from "./periods";
import { LineupsView } from "./lineups";
import { SeasonChrome, normalizeTab } from "./chrome";
import { Overview } from "./overview";
import { TrendsView } from "./trends";
import { teamTrends } from "@/lib/stats/team-trends";
import { GamesList } from "./games-list";
import { summarize } from "./game-row";
import { PlayersView, type PlayerPeriod } from "./players-view";
import { Jt } from "./jt";
import { Section } from "./section";
import { dlabel, firstWord, side, tint, tone } from "./format";

const PERIOD_LABEL: Record<string, string> = { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4", h1: "1st half", h2: "2nd half", ot: "OT" };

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

  const shortOpp = (name: string) => {
    const w = firstWord(name);
    return w.length > 9 ? `${w.slice(0, 8)}.` : w;
  };
  const filterGames = season.games.map((g) => ({
    key: g.key,
    label: `${side(g)} ${g.opponent} ${dlabel(g.date)}`,
    short: `${g.location === "away" ? "@" : ""}${shortOpp(g.opponent)} ${dlabel(g.date)}`,
    date: g.date ?? "",
    result: g.result,
  }));
  let situationNote: string | undefined;
  if (sitOn) {
    const c = coverage(inScope, view.games);
    const untimed = inScope.filter((g) => !g.log.hasClock).length;
    situationNote = `That is ${Math.round(c.share * 100)}% of the floor time and ${c.plays} of ${c.playsAll} plays.${untimed > 0 ? ` ${untimed} ${untimed === 1 ? "game was" : "games were"} tracked without a clock, so ${untimed === 1 ? "its" : "their"} timing is estimated.` : ""}`;
  }

  const explorerPlayers = season.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name }));
  const explorerGames = season.games.map((g) => ({ id: g.key, label: `${g.location === "away" ? "@" : "vs"} ${g.opponent} ${fmtDate(g.date)}`, opponent: g.opponent }));
  const onOffOf = (s: SeasonAnalysis) =>
    s.players
      .map((p) => ({ p, o: s.onOff[p.id] }))
      .filter((r) => r.o && r.o.netOn !== null)
      .sort((a, b) => ((b.o.netOn ?? 0) - (b.o.netOff ?? 0)) - ((a.o.netOn ?? 0) - (a.o.netOff ?? 0)));

  const TERM_FOR: Record<string, string> = { sc: "secondchance", pot: "offtov", ortg: "ortg", efg: "efg", tov: "tovpct", orb: "orbpct", ftr: "ftr", p3r: "p3r", p3: "tppct", p2: "p2", ft: "ftpct", ast: "astrate", stl: "stlrate", blk: "blkrate" };
  const cmp = (a: number | null, b: number | null, high = true) => (a === null || b === null || a === b ? null : high ? a > b : a < b);
  return (
    <main data-wide className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
      <SeasonChrome base={base} teamName={teamName} gamesTracked={n} tab={tab} gamesParam={gamesParam} situation={situation} filterGames={filterGames} selected={keys} situationNote={situationNote} />

      {tab === "overview" && <Overview season={season} base={base} teamName={teamName} />}

      {tab === "trends" && <TrendsView data={teamTrends(season.games)} teamName={teamName} />}

      {tab === "games" && (
        <section className="sx first" id="gm">
          <div className="sx-h">
            <h2>Games</h2>
            <p className="note">Tap a game for its line score and what happened, then open the game page for the score, what drove it, team numbers, box score, flow and shots.</p>
          </div>
          <GamesList games={[...season.games].reverse().map(summarize)} base={base} teamName={teamName} />
          <RematchCompare data={rematches(season.games)} base={base} />
        </section>
      )}

      {tab === "periods" && (() => {
        const one = keys.length === 1 ? inScope[0] : null;
        const keep = `${gamesParam ? `&games=${gamesParam}` : ""}${sitQs}`;
        const who = new Map(season.players.map((p) => [p.id, { jersey: p.jersey, name: p.name }]));
        return (
          <>
            <PeriodsView games={inScope} players={who} base={base} keep={keep} q={Number(sp.q) >= 1 && Number(sp.q) <= 4 ? Number(sp.q) : null} oppName={one ? one.opponent : "Opponent"} single={!!one} />
            {one && (
              <p className="fn" style={{ marginTop: 22 }}>
                <Link href={`${base}/games/${one.key}`} className="lk">Open the full game page</Link> for the replay, shot chart and lineups.
              </p>
            )}
          </>
        );
      })()}

      {tab === "lineups" && (
        <>
          <p className="tv-only fn" style={{ marginTop: 22 }}>Lineups are hidden in Team view. Turn it off to see them.</p>
          <div className="tv-hide">
            <LineupsView
              key={`${keys.join(",")}|${situation.importance}|${situation.lead}`}
              season={view}
              base={base}
              keep={`${gamesParam ? `&games=${gamesParam}` : ""}${sitQs}`}
              initial={(sp.p ?? "").split(",").filter(Boolean)}
              initialFocus={(FOCUSES.some((f) => f.id === sp.focus) ? sp.focus : "balanced") as Focus}
              where={where}
            />
          </div>
        </>
      )}

      {tab === "players" && (() => {
        const onOffRows = onOffOf(view);
        const cols = teamByPeriod(inScope).filter((c) => c.id !== "all" && c.games > 0 && (c.id !== "ot" || c.us.pts + c.opp.pts > 0));
        const withHref = (rows: { id: string; jersey: string; name: string; line: StatLine }[]) => rows.map((r) => ({ ...r, href: `${base}/players/${r.id}` }));
        const periods: PlayerPeriod[] = [
          { id: "all", label: "Whole game", rows: withHref(view.players), team: view.team, opp: sitOn ? null : view.oppTeam },
          ...cols.map((c) => ({ id: c.id, label: PERIOD_LABEL[c.id] ?? c.label, rows: withHref(playersByPeriod(inScope, c.id)), team: c.us, opp: c.opp })),
        ];
        const prof = sitOn ? teamProfile(view) : null;
        const usage = usageMap(view.players, view.team);
        return (
          <>
            <Section
              first
              id="pl"
              title="Players"
              note={`${sitOn ? `${describeSituation(situation)}. ` : ""}Pick a quarter or half to see only what happened inside it. Tap a player for their game log and shot chart.`}
            >
              <PlayersView
                key={`${keys.join(",")}|${situation.importance}|${situation.lead}`}
                periods={periods}
                untimed={inScope.some((g) => !g.log.hasClock)}
                note={sitOn && cols.length > 0 ? "The situation filter applies to the whole game, so single periods show every game in scope." : undefined}
              />
            </Section>
            {prof && (
              <Section id="pl-p" title="Team profile" note={`Team numbers for ${describeSituation(situation)} only.`}>
                <dl className="facts" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                  <div>
                    <dd>{prof.pace === null ? "–" : fix(prof.pace)}</dd>
                    <dt><Term k="pace">Pace</Term></dt>
                    <small>possessions per 24 min</small>
                  </div>
                  <div>
                    <dd className={tone(prof.net ?? 0)}>{prof.net === null ? "–" : signed(Math.round(prof.net * 10) / 10)}</dd>
                    <dt><Term k="net">Net rating</Term></dt>
                    <small>points per 100</small>
                  </div>
                  <div>
                    <dd>{prof.pythag === null ? "–" : pct(prof.pythag)}</dd>
                    <dt><Term k="pythag">Pythagorean</Term></dt>
                    <small>expected win %</small>
                  </div>
                </dl>
                <div className="tbw" style={{ marginTop: 12 }}>
                  <table className="tm">
                    <thead>
                      <tr>
                        <th className="pl" style={{ borderBottom: "2px solid var(--ink)" }} />
                        <th style={{ padding: "11px 9px 6px", borderBottom: "2px solid var(--ink)" }}>Us</th>
                        <th style={{ padding: "11px 9px 6px", borderBottom: "2px solid var(--ink)" }}>Them</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prof.rows.map((r) => {
                        const f = (v: number | null) => (r.kind === "pct" ? pct(v, 1) : fix(v));
                        const better = r.good === null ? null : cmp(r.us, r.opp, r.good === "high");
                        return (
                          <tr key={r.label}>
                            <th className="pl">{TERM_FOR[r.key ?? ""] ? <Term k={TERM_FOR[r.key ?? ""]}>{r.label}</Term> : r.label}</th>
                            <td className="u" style={better === true ? { fontWeight: 800 } : undefined}>{f(r.us)}</td>
                            <td className="o" style={better === false ? { fontWeight: 800 } : undefined}>{f(r.opp)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Section>
            )}
            {onOffRows.length > 0 && (
              <div className="tv-hide">
                <Section id="pl-o" title="On and off the floor" note="Team points per 24 minutes with each player on the floor and off it. A big swing means the team does better with that player out there.">
                  <div className="tbw">
                    <table className="box">
                      <thead>
                        <tr>
                          <th className="hd pl">Player</th>
                          <th className="hd"><Term k="swing">Net on</Term></th>
                          <th className="hd"><Term k="swing">Net off</Term></th>
                          <th className="hd"><Term k="swing">Swing</Term></th>
                        </tr>
                      </thead>
                      <tbody>
                        {onOffRows.map(({ p, o }) => {
                          const swing = o.netOff === null ? null : (o.netOn ?? 0) - o.netOff;
                          return (
                            <tr key={p.id}>
                              <td className="pl">
                                <Link href={`${base}/players/${p.id}`} style={{ display: "inline-flex", alignItems: "center" }}>
                                  <Jt jersey={p.jersey} />
                                  {p.name}
                                </Link>
                              </td>
                              <td>{o.netOn === null ? "–" : signed(Math.round(o.netOn * 10) / 10)}</td>
                              <td>{o.netOff === null ? "–" : signed(Math.round(o.netOff * 10) / 10)}</td>
                              <td className={`pm ${swing === null ? "" : tone(swing)}`} style={swing === null ? undefined : tint(swing, 10)}>
                                {swing === null ? "–" : signed(Math.round(swing * 10) / 10)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="fn">Only games tracked with a clock count.</p>
                </Section>
              </div>
            )}
            <div className="tv-hide">
              <AtTheLine data={ftSplit(view.games)} base={base} />
            </div>
            {usage && (
              <div className="tv-hide">
                <UsageScatter map={usage} base={base} />
              </div>
            )}
          </>
        );
      })()}

      {tab === "shots" && (() => {
        const shotGames = situationGames(inScope, situation);
        const allShots = shotGames.flatMap((g) => g.shots);
        return (
          <>
            <Section id="sh" first title="Shots" note={`${allShots.length} shots across ${shotGames.length} games${sitOn ? `, ${describeSituation(situation)}` : ""}. Opponent shots are located but not tied to a player.`}>
              <ShotsView key={`${keys.join(",")}|${situation.importance}|${situation.lead}`} shots={allShots} players={explorerPlayers} games={explorerGames} usName={teamName} oppName="Opponents" />
            </Section>
            <ShotLuck counts={luckCounts(allShots)} games={shotGames.length} />
          </>
        );
      })()}
    </main>
  );
}
