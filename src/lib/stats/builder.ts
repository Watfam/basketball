import { addLine, emptyLine, type GameAnalysis, type StatLine } from "./game";
import { totalSeconds } from "./describe";
import type { LineupRating } from "./quarters";

/** Everything the lineup builder needs about one player, from games where we know who was on the floor and for how long. */
export interface BuilderPlayer {
  id: string;
  jersey: string;
  name: string;
  /** Seconds on the floor in timed games. */
  sec: number;
  games: number;
  line: StatLine;
}

/** Counting totals for some stretch of floor time. */
export interface Projection {
  sec: number;
  pts: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  /** Points the team scores / allows over that stretch. */
  pf: number;
  pa: number;
}

export interface BuilderData {
  players: BuilderPlayer[];
  /** A regulation game, in seconds (the average over timed games). */
  gameSec: number;
  /** The whole team, per second of game time, as a Projection with sec = 1. */
  team: Projection;
  /** Games with a clock that fed the numbers. */
  games: number;
}

/** Under this much floor time a player's rates are mostly noise, so the builder will not pick them for you. */
export const MIN_SEC = 600;

const REG_PERIODS = 4;

export function builderData(games: GameAnalysis[]): BuilderData {
  const timed = games.filter((g) => g.log.hasClock);
  const byPlayer = new Map<string, BuilderPlayer>();
  for (const g of timed) {
    const meta = new Map(g.log.players.map((p) => [p.id, p]));
    for (const [id, line] of Object.entries(g.lines)) {
      if (line.sec <= 0) continue;
      const m = meta.get(id);
      const cur = byPlayer.get(id) ?? { id, jersey: m?.jersey ?? "", name: m?.name ?? id, sec: 0, games: 0, line: emptyLine() };
      if (m) {
        cur.jersey = m.jersey;
        cur.name = m.name;
      }
      cur.sec += line.sec;
      cur.games++;
      cur.line = addLine(cur.line, line);
      byPlayer.set(id, cur);
    }
  }

  const regSecs = timed.map((g) => g.log.periodLen.slice(0, REG_PERIODS).reduce((a, b) => a + b, 0)).filter((s) => s > 0);
  const gameSec = regSecs.length ? Math.round(regSecs.reduce((a, b) => a + b, 0) / regSecs.length) : 1440;

  const allSec = timed.reduce((a, g) => a + (g.windowSec ?? totalSeconds(g.log)), 0);
  const tl = timed.reduce((a, g) => addLine(a, g.team), emptyLine());
  const per = (v: number) => (allSec > 0 ? v / allSec : 0);
  const team: Projection = {
    sec: 1,
    pts: per(timed.reduce((a, g) => a + g.us, 0)),
    fgm: per(tl.fgm),
    fga: per(tl.fga),
    tpm: per(tl.tpm),
    tpa: per(tl.tpa),
    ftm: per(tl.ftm),
    fta: per(tl.fta),
    oreb: per(tl.oreb),
    dreb: per(tl.dreb),
    ast: per(tl.ast),
    stl: per(tl.stl),
    blk: per(tl.blk),
    tov: per(tl.tov),
    pf: per(timed.reduce((a, g) => a + g.us, 0)),
    pa: per(timed.reduce((a, g) => a + g.opp, 0)),
  };

  return { players: [...byPlayer.values()].sort((a, b) => b.sec - a.sec), gameSec, team, games: timed.length };
}

/** What this stretch of floor time looks like for the team on average, scaled to `sec`. */
export function typical(team: Projection, sec: number): Projection {
  const out = { ...team, sec } as Projection;
  for (const k of Object.keys(out) as (keyof Projection)[]) if (k !== "sec") out[k] = team[k] * sec;
  return out;
}

/**
 * Five players playing `sec` seconds together, built from what each does per second on the floor.
 * Box-score stats add up, so points scored is the sum of their points. Points allowed is a team
 * number while each player is on, so it is averaged instead of added.
 */
export function project(group: BuilderPlayer[], sec: number): Projection {
  const out: Projection = { sec, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pa: 0 };
  if (group.length === 0) return out;
  for (const p of group) {
    const k = p.sec > 0 ? sec / p.sec : 0;
    out.pts += p.line.pts * k;
    out.fgm += p.line.fgm * k;
    out.fga += p.line.fga * k;
    out.tpm += p.line.tpm * k;
    out.tpa += p.line.tpa * k;
    out.ftm += p.line.ftm * k;
    out.fta += p.line.fta * k;
    out.oreb += p.line.oreb * k;
    out.dreb += p.line.dreb * k;
    out.ast += p.line.ast * k;
    out.stl += p.line.stl * k;
    out.blk += p.line.blk * k;
    out.tov += p.line.tov * k;
    out.pa += (p.line.pa * k) / group.length;
  }
  out.pf = out.pts;
  return out;
}

export type MetricKey = "pts" | "fg" | "tp" | "ft" | "efg" | "oreb" | "dreb" | "reb" | "ast" | "stl" | "blk" | "tov" | "pa" | "net";

export interface Metric {
  key: MetricKey;
  label: string;
  term?: string;
  group: "Scoring" | "Rebounding" | "Playmaking and defense";
  /** Which way is better. */
  better: "high" | "low";
  kind: "count" | "pct";
}

export const METRICS: Metric[] = [
  { key: "pts", label: "Points", term: "pts", group: "Scoring", better: "high", kind: "count" },
  { key: "fg", label: "FG%", term: "fgpct", group: "Scoring", better: "high", kind: "pct" },
  { key: "tp", label: "3P%", term: "tppct", group: "Scoring", better: "high", kind: "pct" },
  { key: "ft", label: "FT%", term: "ftpct", group: "Scoring", better: "high", kind: "pct" },
  { key: "efg", label: "eFG%", term: "efg", group: "Scoring", better: "high", kind: "pct" },
  { key: "oreb", label: "Off. rebounds", term: "oreb", group: "Rebounding", better: "high", kind: "count" },
  { key: "dreb", label: "Def. rebounds", group: "Rebounding", better: "high", kind: "count" },
  { key: "reb", label: "Rebounds", term: "reb", group: "Rebounding", better: "high", kind: "count" },
  { key: "ast", label: "Assists", term: "ast", group: "Playmaking and defense", better: "high", kind: "count" },
  { key: "stl", label: "Steals", term: "stl", group: "Playmaking and defense", better: "high", kind: "count" },
  { key: "blk", label: "Blocks", term: "blk", group: "Playmaking and defense", better: "high", kind: "count" },
  { key: "tov", label: "Turnovers", term: "tov", group: "Playmaking and defense", better: "low", kind: "count" },
  { key: "pa", label: "Points allowed", group: "Playmaking and defense", better: "low", kind: "count" },
  { key: "net", label: "Plus / minus", term: "pm", group: "Playmaking and defense", better: "high", kind: "count" },
];

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** A metric's value for a stretch of floor time: counts as-is, percentages as 0-1. */
export function metricValue(p: Projection, key: MetricKey): number | null {
  switch (key) {
    case "fg":
      return ratio(p.fgm, p.fga);
    case "tp":
      return ratio(p.tpm, p.tpa);
    case "ft":
      return ratio(p.ftm, p.fta);
    case "efg":
      return ratio(p.fgm + 0.5 * p.tpm, p.fga);
    case "reb":
      return p.oreb + p.dreb;
    case "net":
      return p.pf - p.pa;
    default:
      return p[key];
  }
}

export type Focus = "balanced" | "offense" | "defense" | "rebounding";

export const FOCUSES: { id: Focus; label: string; blurb: string; weights: Partial<Record<MetricKey, number>> }[] = [
  {
    id: "balanced",
    label: "Balanced",
    blurb: "Scores, rebounds and defends without a hole.",
    weights: { pts: 0.6, efg: 0.6, oreb: 0.4, dreb: 0.6, ast: 0.4, stl: 0.6, blk: 0.4, tov: 1, pa: 0.6 },
  },
  {
    id: "offense",
    label: "Offense",
    blurb: "Points, shooting, offensive boards, assists and taking care of the ball.",
    weights: { pts: 1, efg: 1, oreb: 0.75, ast: 0.75, tov: 1.25 },
  },
  {
    id: "defense",
    label: "Defense",
    blurb: "Defensive rebounds, steals, blocks and holding the score down, without giving the ball away.",
    weights: { dreb: 1, stl: 1, blk: 0.75, pa: 1, tov: 0.75 },
  },
  {
    id: "rebounding",
    label: "Rebounding",
    blurb: "Offensive and defensive boards.",
    weights: { oreb: 1, dreb: 1, tov: 0.75 },
  },
];

export const focusOf = (id: Focus) => FOCUSES.find((f) => f.id === id) ?? FOCUSES[0];

const LOW_BETTER: MetricKey[] = ["tov", "pa"];

/** Shooting percentages for a few shots are mostly luck, so pull them toward the team's mark before comparing. */
const SHRINK_SHOTS = 10;

function perSec(p: BuilderPlayer, key: MetricKey, team: Projection): number | null {
  if (p.sec <= 0) return null;
  const l = p.line;
  switch (key) {
    case "efg": {
      const prior = ratio(team.fgm + 0.5 * team.tpm, team.fga) ?? 0.4;
      return (l.fgm + 0.5 * l.tpm + SHRINK_SHOTS * prior) / (l.fga + SHRINK_SHOTS);
    }
    case "pa":
      return l.pa / p.sec;
    case "pts":
    case "oreb":
    case "dreb":
    case "ast":
    case "stl":
    case "blk":
    case "tov":
      return l[key] / p.sec;
    default:
      return null;
  }
}

/** Beyond this many standard deviations above the group's turnover rate, a player is costing the lineup possessions whatever else they do. */
const SLOPPY_Z = 0.5;
const SLOPPY_PENALTY = 1.25;

/** How well each player fits a focus, as a sum of z-scores against the other players who have enough minutes. Higher is better. */
export function focusScores(players: BuilderPlayer[], focus: Focus, team: Projection): Map<string, number> {
  const pool = players.filter((p) => p.sec >= MIN_SEC);
  const out = new Map<string, number>();
  if (pool.length < 2) return out;
  const weights = focusOf(focus).weights;
  for (const p of pool) out.set(p.id, 0);
  for (const [k, w] of Object.entries(weights) as [MetricKey, number][]) {
    const vals = pool.map((p) => perSec(p, k, team) ?? 0);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
    if (sd === 0) continue;
    pool.forEach((p, i) => {
      const z = (vals[i] - mean) / sd;
      out.set(p.id, (out.get(p.id) ?? 0) + w * (LOW_BETTER.includes(k) ? -z : z));
    });
  }
  // Ball security counts in every focus. A lineup should not be bought with turnovers, so a player who
  // gives the ball away more than most loses extra ground on top of the focus weight.
  const tovs = pool.map((p) => perSec(p, "tov", team) ?? 0);
  const tovMean = tovs.reduce((a, b) => a + b, 0) / tovs.length;
  const tovSd = Math.sqrt(tovs.reduce((a, b) => a + (b - tovMean) ** 2, 0) / tovs.length);
  if (tovSd > 0) {
    pool.forEach((p, i) => {
      const z = (tovs[i] - tovMean) / tovSd;
      if (z > SLOPPY_Z) out.set(p.id, (out.get(p.id) ?? 0) - SLOPPY_PENALTY * (z - SLOPPY_Z));
    });
  }
  return out;
}

/** The players who best finish a lineup for this focus, given the ones already chosen. */
export function bestFit(players: BuilderPlayer[], focus: Focus, chosen: string[], team: Projection, size = 5): string[] {
  const need = size - chosen.length;
  if (need <= 0) return [];
  const scores = focusScores(players, focus, team);
  return players
    .filter((p) => !chosen.includes(p.id) && scores.has(p.id))
    .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
    .slice(0, need)
    .map((p) => p.id);
}

/** A player's rate for a metric over a stretch of floor time, for the picker. Percentages as 0-1. */
export function playerStat(p: BuilderPlayer, key: MetricKey, sec: number): number | null {
  return metricValue(project([p], sec), key);
}

export interface LiteLineup {
  key: string;
  players: string[];
  possUs: number;
  sec: number;
  pf: number;
  pa: number;
  net: number | null;
  ortg: number | null;
  drtg: number | null;
  games: number;
}

export const liteLineups = (ratings: LineupRating[]): LiteLineup[] =>
  ratings
    .filter((r) => r.possUs > 0 || r.sec > 0)
    .map((r) => ({ key: r.key, players: r.players, possUs: r.possUs, sec: r.sec, pf: r.pf, pa: r.pa, net: r.net, ortg: r.ortg, drtg: r.drtg, games: r.games }));

export const lineupKey = (ids: string[]) => [...ids].sort().join("+");

/** The real results for exactly this five, and the groups that share four of them. */
export function groupHistory(lineups: LiteLineup[], ids: string[]): { exact: LiteLineup | null; close: LiteLineup[] } {
  const key = lineupKey(ids);
  const set = new Set(ids);
  const exact = lineups.find((l) => l.key === key) ?? null;
  const close = lineups
    .filter((l) => l.key !== key && l.players.filter((p) => set.has(p)).length >= 4)
    .sort((a, b) => b.possUs - a.possUs || b.sec - a.sec)
    .slice(0, 3);
  return { exact, close };
}
