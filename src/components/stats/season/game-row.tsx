import type { ReactNode } from "react";
import type { GameAnalysis, StatLine } from "@/lib/stats/game";
import { killShotsOf } from "@/lib/stats/team-stats";
import { closingOf } from "@/lib/stats/closing";
import { dlabel, marginTrace, side, sg, tint } from "./format";

/** The few numbers a game row and its detail need, small enough to hand to a client component. */
export interface GameSummary {
  key: string;
  result: "W" | "L" | "T";
  opponent: string;
  location: "home" | "away" | "neutral";
  date: string | null;
  overtime: boolean;
  timed: boolean;
  /** The game reaches the last five minutes of Q4, so it has a Closing section. */
  hasClosing: boolean;
  us: number;
  opp: number;
  qus: number[];
  qopp: number[];
  trace: number[];
  biggestLead: { us: number; opp: number };
  leadChanges: number;
  /** Seconds each side led, when the game has a clock. */
  timeAhead: { us: number; opp: number } | null;
  team: StatLine;
  oppTeam: StatLine;
  kills: { side: 0 | 1; pts: number; when: string }[];
}

export function summarize(g: GameAnalysis): GameSummary {
  return {
    key: g.key,
    result: g.result,
    opponent: g.opponent,
    location: g.location as GameSummary["location"],
    date: g.date,
    overtime: g.overtime,
    timed: g.log.hasClock,
    hasClosing: closingOf(g) !== null,
    us: g.us,
    opp: g.opp,
    qus: g.quarters.us,
    qopp: g.quarters.opp,
    trace: marginTrace(g.flow),
    biggestLead: g.biggestLead,
    leadChanges: g.leadChanges,
    timeAhead: g.timeAhead,
    team: g.team,
    oppTeam: g.oppTeam,
    kills: killShotsOf(g).map((k) => ({ side: k.side, pts: k.pts, when: k.when })),
  };
}

/** Margin through the game: green where we led, red where we trailed. */
export function Spark({ trace }: { trace: number[] }) {
  const n = trace.length;
  const W = 120;
  const H = 34;
  const mx = Math.max(8, ...trace.map(Math.abs));
  const y = (v: number) => H / 2 - (v / mx) * (H / 2 - 2);
  const x = (i: number) => (i / (n - 1)) * W;
  const line = trace.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = (f: (v: number) => number) => `M${x(0)},${H / 2}${trace.map((v, i) => `L${x(i).toFixed(1)},${y(f(v)).toFixed(1)}`).join("")}L${x(n - 1)},${H / 2}Z`;
  return (
    <svg className="spk" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Margin through the game">
      <path d={area((v) => Math.max(v, 0))} style={{ fill: "var(--good)", opacity: 0.55 }} />
      <path d={area((v) => Math.min(v, 0))} style={{ fill: "var(--bad)", opacity: 0.55 }} />
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} style={{ stroke: "var(--ink)", strokeOpacity: 0.3 }} />
      <path d={line} fill="none" strokeWidth={1.2} vectorEffect="non-scaling-stroke" style={{ stroke: "var(--ink)" }} />
    </svg>
  );
}

/** The inside of a game row: result, who and when, score, quarter margins and the margin trace. */
export function GameRowBody({ g }: { g: GameSummary }): ReactNode {
  return (
    <>
      <span className={`res ${g.result === "W" ? "w" : g.result === "L" ? "l" : ""}`}>{g.result}</span>
      <span className="gm">
        <b>
          {side(g)} {g.opponent}
        </b>
        <span>
          {dlabel(g.date)}
          {g.overtime ? " · OT" : ""}
          {g.timed ? "" : " · no clock"}
        </span>
      </span>
      <span className="gsc">
        <span className="u">{g.us}</span>
        <i>-</i>
        <span className="o">{g.opp}</span>
      </span>
      <span className="qs" style={{ gridTemplateColumns: `repeat(${g.qus.length}, 1fr)` }}>
        {g.qus.map((u, i) => {
          const d = u - g.qopp[i];
          return (
            <span key={i} style={tint(d, 8)}>
              <small>{i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</small>
              {sg(d)}
            </span>
          );
        })}
      </span>
      <Spark trace={g.trace} />
    </>
  );
}
