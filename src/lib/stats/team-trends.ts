import { possessions } from "./derive";
import type { GameAnalysis, StatLine } from "./game";

export type TrendGroupId = "offense" | "rebounding" | "defense";

interface MetricDef {
  key: string;
  label: string;
  group: TrendGroupId;
  /** Shown as a percentage, or as a plain number. */
  fmt: "pct" | "num";
  /** Which way is good for us. */
  good: "high" | "low";
  hint: string;
  /** Numerator and denominator for one game; a plain count uses a denominator of 1. */
  parts: (g: GameAnalysis, u: StatLine, o: StatLine) => { n: number; d: number };
  scale?: number;
}

const count = (n: number) => ({ n, d: 1 });

export const TEAM_METRICS: MetricDef[] = [
  { key: "pts", label: "Points", group: "offense", fmt: "num", good: "high", hint: "Points we scored.", parts: (g) => count(g.us) },
  { key: "ortg", label: "Points per 100", group: "offense", fmt: "num", good: "high", hint: "Points we scored per 100 possessions, so a fast game and a slow game compare fairly.", scale: 100, parts: (_g, u) => ({ n: u.pts, d: possessions(u) }) },
  { key: "fg", label: "FG%", group: "offense", fmt: "pct", good: "high", hint: "Share of our shots that went in.", parts: (_g, u) => ({ n: u.fgm, d: u.fga }) },
  { key: "tp", label: "3P%", group: "offense", fmt: "pct", good: "high", hint: "Share of our threes that went in.", parts: (_g, u) => ({ n: u.tpm, d: u.tpa }) },
  { key: "ft", label: "FT%", group: "offense", fmt: "pct", good: "high", hint: "Share of our free throws that went in.", parts: (_g, u) => ({ n: u.ftm, d: u.fta }) },
  { key: "tov", label: "Turnover rate", group: "offense", fmt: "pct", good: "low", hint: "Turnovers per possession. Lower is better.", parts: (_g, u) => ({ n: u.tov, d: possessions(u) }) },
  { key: "ast", label: "Assists", group: "offense", fmt: "num", good: "high", hint: "Assists we recorded.", parts: (_g, u) => count(u.ast) },

  { key: "reb", label: "Rebound %", group: "rebounding", fmt: "pct", good: "high", hint: "Our share of every rebound in the game, both ends.", parts: (_g, u, o) => ({ n: u.oreb + u.dreb, d: u.oreb + u.dreb + o.oreb + o.dreb }) },
  { key: "orb", label: "Off. rebound %", group: "rebounding", fmt: "pct", good: "high", hint: "Share of our missed shots we got back.", parts: (_g, u, o) => ({ n: u.oreb, d: u.oreb + o.dreb }) },
  { key: "drb", label: "Def. rebound %", group: "rebounding", fmt: "pct", good: "high", hint: "Share of their missed shots we rebounded.", parts: (_g, u, o) => ({ n: u.dreb, d: u.dreb + o.oreb }) },
  { key: "oreb", label: "Off. rebounds", group: "rebounding", fmt: "num", good: "high", hint: "Offensive rebounds we grabbed.", parts: (_g, u) => count(u.oreb) },
  { key: "dreb", label: "Def. rebounds", group: "rebounding", fmt: "num", good: "high", hint: "Defensive rebounds we grabbed.", parts: (_g, u) => count(u.dreb) },

  { key: "papts", label: "Points allowed", group: "defense", fmt: "num", good: "low", hint: "Points the other team scored. Lower is better.", parts: (g) => count(g.opp) },
  { key: "drtg", label: "Allowed per 100", group: "defense", fmt: "num", good: "low", hint: "Points they scored per 100 of their possessions. Lower is better.", scale: 100, parts: (_g, _u, o) => ({ n: o.pts, d: possessions(o) }) },
  { key: "ofg", label: "Opp. FG%", group: "defense", fmt: "pct", good: "low", hint: "Share of their shots that went in. Lower is better.", parts: (_g, _u, o) => ({ n: o.fgm, d: o.fga }) },
  { key: "otp", label: "Opp. 3P%", group: "defense", fmt: "pct", good: "low", hint: "Share of their threes that went in. Lower is better.", parts: (_g, _u, o) => ({ n: o.tpm, d: o.tpa }) },
  { key: "otov", label: "Turnovers forced", group: "defense", fmt: "pct", good: "high", hint: "Their turnovers per possession. Higher is better for us.", parts: (_g, _u, o) => ({ n: o.tov, d: possessions(o) }) },
  { key: "stl", label: "Steals", group: "defense", fmt: "num", good: "high", hint: "Steals we made.", parts: (_g, u) => count(u.stl) },
  { key: "blk", label: "Blocks", group: "defense", fmt: "num", good: "high", hint: "Shots we blocked.", parts: (_g, u) => count(u.blk) },
];

export const TREND_GROUPS: { id: TrendGroupId; label: string; note: string }[] = [
  { id: "offense", label: "Offense", note: "What we did with the ball." },
  { id: "rebounding", label: "Rebounding", note: "Who won the glass." },
  { id: "defense", label: "Defense", note: "What the other team managed against us." },
];

export interface TrendGame {
  key: string;
  date: string | null;
  opponent: string;
  location: GameAnalysis["location"];
  result: "W" | "L" | "T";
  us: number;
  opp: number;
}

export interface MetricTrend {
  key: string;
  label: string;
  group: TrendGroupId;
  fmt: "pct" | "num";
  good: "high" | "low";
  hint: string;
  /** One value per game, oldest first; null when the game has nothing to measure (no threes taken). */
  values: (number | null)[];
  /** Three-game rolling value, null for the first two games. */
  rolling: (number | null)[];
  season: number | null;
  /** Last three games together. */
  recent: number | null;
  /** Every game before those three. */
  before: number | null;
  /** Whether the last three are meaningfully above, below or in line with the games before them; null with too few games. */
  move: "up" | "down" | "steady" | null;
  /** Whether that move is good news for us. */
  better: boolean | null;
}

export interface TeamTrends {
  games: TrendGame[];
  metrics: MetricTrend[];
}

const RECENT = 3;

function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Every game's number for each team stat, with the season, last-three and earlier values weighted by attempts rather than averaged as percentages. */
export function teamTrends(input: GameAnalysis[]): TeamTrends {
  const games = [...input].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.key.localeCompare(b.key));
  const metrics = TEAM_METRICS.map((def): MetricTrend => {
    const scale = def.scale ?? 1;
    const parts = games.map((g) => def.parts(g, g.team, g.oppTeam));
    const ratio = (ps: { n: number; d: number }[]) => {
      const n = ps.reduce((a, p) => a + p.n, 0);
      const d = ps.reduce((a, p) => a + p.d, 0);
      return d > 0 ? (n / d) * scale : null;
    };
    const values = parts.map((p) => (p.d > 0 ? (p.n / p.d) * scale : null));
    const rolling = parts.map((_, i) => (i + 1 >= RECENT ? ratio(parts.slice(i + 1 - RECENT, i + 1)) : null));
    const k = parts.length;
    const recentParts = parts.slice(Math.max(0, k - RECENT));
    const beforeParts = parts.slice(0, Math.max(0, k - RECENT));
    const season = ratio(parts);
    const recent = k >= RECENT + 2 ? ratio(recentParts) : null;
    const before = k >= RECENT + 2 ? ratio(beforeParts) : null;

    let move: MetricTrend["move"] = null;
    if (recent !== null && before !== null) {
      const noise = sd(values.filter((v): v is number => v !== null));
      const delta = recent - before;
      const spread = noise * Math.sqrt(1 / recentParts.length + 1 / beforeParts.length);
      move = Math.abs(delta) < spread ? "steady" : delta > 0 ? "up" : "down";
    }
    const better = move === null ? null : move === "steady" ? null : (move === "up") === (def.good === "high");
    return { key: def.key, label: def.label, group: def.group, fmt: def.fmt, good: def.good, hint: def.hint, values, rolling, season, recent, before, move, better };
  });
  return {
    games: games.map((g) => ({ key: g.key, date: g.date, opponent: g.opponent, location: g.location, result: g.result, us: g.us, opp: g.opp })),
    metrics,
  };
}
