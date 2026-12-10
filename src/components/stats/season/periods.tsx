import Link from "next/link";
import type { GameAnalysis } from "@/lib/stats/game";
import { droughtsOf } from "@/lib/stats/droughts";
import { teamByPeriod } from "@/lib/stats/periods";
import { lineupRatings, quarterDiagnosis, quarterSegments, rotationByQuarter, segmentDetails } from "@/lib/stats/quarters";
import { Term } from "../term";
import { SegmentExplorer } from "../segment-explorer";
import { PeriodTable } from "./period-table";
import { Jt } from "./jt";
import { Section, SubHead } from "./section";
import { c1, clamp, dlabel, mins, sg, sg1, tint, tone } from "./format";

interface Who {
  jersey: string;
  name: string;
}

/**
 * Periods: how each quarter and half goes, why the weak one is weak, the team numbers side by side, when inside a
 * quarter we win it, the dry spells, and who was on the floor. Driven by the address (`q` picks the quarter to explain).
 */
export function PeriodsView({ games, players, base, keep, q, oppName, single }: { games: GameAnalysis[]; players: Map<string, Who>; base: string; keep: string; q: number | null; oppName: string; single: boolean }) {
  const cols = teamByPeriod(games).filter((c) => c.games > 0 && (c.id !== "ot" || c.us.pts + c.opp.pts > 0));
  const dg = [1, 2, 3, 4].map((n) => quarterDiagnosis(games, n));
  const picked = q !== null && dg[q - 1] ? q - 1 : dg.reduce((w, d, i) => (d && (dg[w] === null || d.gap < (dg[w]?.gap ?? 0)) ? i : w), dg.findIndex((d) => d));
  const d = dg[picked] ?? null;
  const href = (n: number) => `${base}?tab=periods&q=${n}${keep}#pe-w`;

  const hh = (["h1", "h2", "all"] as const).map((id) => cols.find((c) => c.id === id)).filter((c) => !!c);
  const ot = cols.find((c) => c.id === "ot");
  const halves = [...hh, ...(ot ? [ot] : [])];
  const halfLabel: Record<string, string> = { h1: "1st half", h2: "2nd half", all: "Game", ot: "Overtime" };

  const seg = quarterSegments(games);
  const rot = rotationByQuarter(games);
  const hasRot = rot.tiers.some((row) => row.some((t) => t.share > 0));
  const droughts = games
    .flatMap((g) => droughtsOf(g))
    .sort((a, b) => b.sec - a.sec)
    .slice(0, 6);
  const names = (id: string) => players.get(id);
  const lineupsQ = d
    ? lineupRatings(games)
        .filter((l) => l.byQuarter[picked] > 0)
        .sort((a, b) => b.byQuarter[picked] - a.byQuarter[picked])
        .slice(0, 6)
    : [];
  const segDetails = seg.games > 0 ? segmentDetails(games) : [];
  const nameMap = Object.fromEntries([...players].map(([id, p]) => [id, `#${p.jersey} ${p.name.split(" ").slice(-1)[0]}`]));
  const tierName: Record<string, string> = { "4-5": "4 or 5 starters", "2-3": "2 or 3 starters", "0-1": "0 or 1 starter" };

  return (
    <>
      <Section
        first
        id="pe-m"
        title="Margin by period"
        note="Average margin, Evangel minus opponent. Green means we outscore them, red means they outscore us. Tap a quarter to see why."
      >
        <div className="dq">
          {dg.map((x, i) =>
            x ? (
              <Link key={i} href={href(i + 1)} scroll={false} className="dqc" aria-current={i === picked ? "true" : undefined}>
                <div className="band" style={{ background: tint(x.net, 6).background }} />
                <div className="in">
                  <div className="q">Q{i + 1}</div>
                  <div className={`n ${tone(x.net)}`}>{sg1(x.net)}</div>
                  <small>
                    per game, {x.net >= x.otherNet ? "better" : "worse"} than the other quarters ({sg1(x.otherNet)})
                  </small>
                </div>
              </Link>
            ) : (
              <div key={i} className="dqc">
                <div className="in">
                  <div className="q">Q{i + 1}</div>
                  <small>Not played in these games.</small>
                </div>
              </div>
            ),
          )}
        </div>
        {halves.length > 0 && (
          <dl className="facts" style={{ marginTop: 12, gridTemplateColumns: `repeat(${halves.length}, 1fr)` }}>
            {halves.map((c) => {
              const m = (c.us.pts - c.opp.pts) / Math.max(1, c.games);
              return (
                <div key={c.id}>
                  <dd className={tone(m)}>{sg1(m)}</dd>
                  <dt>{halfLabel[c.id]}</dt>
                  <small>
                    {c1(c.us.pts / c.games)}-{c1(c.opp.pts / c.games)} per game
                  </small>
                </div>
              );
            })}
          </dl>
        )}
      </Section>

      <Section id="pe-w" title="Why a quarter went the way it did" note="Shooting, turnovers, boards and free throws, each measured against the other three quarters.">
        {d ? (
          <div className="panel">
            <div className="verdict">
              <div className={`big ${tone(d.gap)}`}>{sg1(d.gap)}</div>
              <p>
                <b>Q{d.q}</b> runs {c1(Math.abs(d.gap))} points a game {d.gap < 0 ? "worse" : "better"} than our other quarters. Each bar is how many points a game that part of the game is worth, red costing us and green helping. Based on {d.games} {d.games === 1 ? "game" : "games"}; shooting swings this big are partly luck over so few games, while turnovers, rebounds, pace and who is on the floor are the parts you can coach.
              </p>
            </div>
            {(() => {
              const cs = [...d.causes].sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
              const mx = Math.max(0.5, ...cs.map((c) => Math.abs(c.pts)));
              return cs.map((c) => {
                const w = (Math.abs(c.pts) / mx) * 46;
                const pos = c.pts >= 0;
                return (
                  <div key={c.key} className="cause">
                    <div>
                      <b>{c.label}</b>
                      <small>{c.detail}</small>
                    </div>
                    <div className="dv">
                      <i style={{ [pos ? "left" : "right"]: "50%", width: `${w}%`, background: pos ? "var(--good)" : "var(--bad)" }} />
                      <em className={pos ? "pos" : "neg"} style={{ [pos ? "left" : "right"]: `calc(50% + ${w}% + 5px)` }}>
                        {sg1(c.pts)}
                      </em>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        ) : (
          <div className="empty">Not enough tracked play to explain a quarter.</div>
        )}
      </Section>

      <Section id="pe-t" title="Team numbers by period" note="Quarters, halves and the full game side by side. This is the table from the box score page, across the season.">
        <PeriodTable columns={cols} oppName={oppName} single={single} />
      </Section>

      <Section id="pe-i" title="Inside each quarter" note={seg.games > 0 ? "Each quarter cut in thirds by the game clock, average margin per game. Shows when in a quarter we win or lose it." : undefined}>
        {seg.games > 0 ? (
          <>
            <div className={`panel${segDetails.length > 0 ? " tv-only" : ""}`}>
              <div className="thirds">
                <div />
                {["Start", "Middle", "End"].map((n) => (
                  <div key={n} className="h">
                    {n}
                  </div>
                ))}
                {seg.cells.map((row, qi) => [
                  <div key={`l${qi}`} className="rl">
                    Q{qi + 1}
                  </div>,
                  ...row.map((c, ci) => {
                    const m = c.net / seg.games;
                    return (
                      <div key={`${qi}-${ci}`} style={tint(clamp(m, -4, 4), 4)}>
                        <b>{sg1(m)}</b>
                        <small>
                          {c1(c.pf / seg.games)} to {c1(c.pa / seg.games)}
                        </small>
                      </div>
                    );
                  }),
                ])}
              </div>
            </div>
            <p className="fn">
              Based on {seg.games} game{seg.games === 1 ? "" : "s"} with a clock.
            </p>
            {d && segDetails.length > 0 && (
              <div className="tv-hide">
                <SubHead title={`Q${d.q} stretch by stretch`} note="Tap a two-minute stretch to see what happened and who was on the floor." />
                <SegmentExplorer key={d.q} q={d.q} details={segDetails} names={nameMap} />
              </div>
            )}
          </>
        ) : (
          <div className="empty">This was tracked without a clock, so it cannot be split into thirds.</div>
        )}
      </Section>

      <Section id="pe-d" title="Dry spells" note="Longest stretches without a made basket, and what was happening.">
        {droughts.length > 0 ? (
          <>
            <div className="panel">
              {droughts.map((x, i) => (
                <div key={i} className="dry">
                  <div className="bd">
                    {mins(x.sec)}
                    <small>NO BASKET</small>
                  </div>
                  <div>
                    <p>
                      <b>
                        {dlabel(x.date)} vs {x.opponent}
                      </b>{" "}
                      · Q{x.q}, {mins(x.fromClock)} to {mins(x.toClock)}
                    </p>
                    <p className="d">
                      {x.fgm}-{x.fga} from the field, {x.tov} turnovers. They scored {x.oppPts}.
                    </p>
                    <div className="mini tv-hide">
                      {x.lineups.slice(0, 3).map((l, j) => (
                        <span key={j} style={{ display: "contents" }}>
                          <span style={{ display: "inline-flex", gap: 2 }}>
                            {l.players.map((id) => (
                              <Jt key={id} sm jersey={names(id)?.jersey ?? "?"} name={names(id)?.name} />
                            ))}
                          </span>
                          <span className="mute">{mins(l.sec)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="fn">
              A dry spell is 3 minutes or more without a made field goal.<span className="tv-hide"> Underneath: the fives on the floor, longest first.</span>
            </p>
          </>
        ) : (
          <div className="empty">No dry spells of 3 minutes or more.</div>
        )}
      </Section>

      {hasRot && (
        <div className="tv-hide">
          <Section
            id="pe-r"
            title="Starters and bench"
            note={
              <>
                How much of each quarter was played with how many <Term k="starters">starters</Term> on the floor, and the net rating of each.
              </>
            }
          >
            <div className="panel">
              {rot.tiers.map((tr, qi) => (
                <div key={qi} className="tier">
                  <div className="q">Q{qi + 1}</div>
                  <div className="tr">
                    {tr.map((t, ti) => (
                      <div key={t.tier} className={`t${ti + 1}`} style={{ flex: Math.max(t.share, 0.04) }} title={`${tierName[t.tier]}: ${Math.round(t.share * 100)}% of the quarter, net ${t.net === null ? "unknown" : sg1(t.net)} per 100 possessions`}>
                        {t.share >= 0.12 ? `${Math.round(t.share * 100)}%` : ""}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <div className="tierk">
                <span>
                  <i style={{ background: "var(--ink)" }} />4 or 5 starters
                </span>
                <span>
                  <i style={{ background: "var(--tier2)" }} />2 or 3
                </span>
                <span>
                  <i style={{ background: "var(--tier3)" }} />0 or 1
                </span>
                <span>Starters are each game&apos;s opening five. Net per 100 possessions for each stretch is below.</span>
              </div>
            </div>
            <div className="tbw">
              <table className="tm">
                <thead>
                  <tr>
                    <th className="pl" style={{ borderBottom: "2px solid var(--ink)" }}>
                      Net per 100
                    </th>
                    {rot.tiers.map((_, qi) => (
                      <th key={qi} style={{ padding: "11px 9px 6px", borderBottom: "2px solid var(--ink)" }}>
                        Q{qi + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2].map((ti) => (
                    <tr key={ti}>
                      <th className="pl">{tierName[rot.tiers[0][ti].tier]}</th>
                      {rot.tiers.map((row, qi) => {
                        const c = row[ti];
                        const thin = c.poss < 8;
                        return (
                          <td key={qi} className={c.net === null || thin ? "mute" : tone(c.net)}>
                            {c.net === null ? "–" : sg(Math.round(c.net))}
                            {thin && c.net !== null ? "*" : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fn">* means fewer than 8 possessions, so treat it as a hint.</p>
          </Section>

          {lineupsQ.length > 0 && d && (
            <Section id="pe-g" title={`Groups that play Q${d.q}`} note="Net points in that quarter only. Plays counts shots and turnovers by the group.">
              <div className="panel">
                {lineupsQ.map((l) => {
                  const n = l.netByQuarter[picked];
                  return (
                    <div key={l.key} className="lrow" style={{ gridTemplateColumns: "auto minmax(0,1fr) 74px" }}>
                      <span className="jts">
                        {l.players.map((id) => (
                          <Jt key={id} sm jersey={names(id)?.jersey ?? "?"} name={names(id)?.name} />
                        ))}
                      </span>
                      <span className="lo">
                        {l.byQuarter[picked]} plays in Q{d.q} · {l.games} {l.games === 1 ? "game" : "games"}
                      </span>
                      <span className="ln">
                        <b className={tone(n)}>{sg(n)}</b>
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="fn">
                The <Link href={`${base}?tab=lineups${keep}`} className="lk">Lineups tab</Link> rates every group over all quarters.
              </p>
            </Section>
          )}
        </div>
      )}

      <p className="fn" style={{ marginTop: 22 }}>
        Who played in each quarter: open <Link href={`${base}?tab=players${keep}`} className="lk">Players</Link> and choose a quarter or half.
      </p>
    </>
  );
}
