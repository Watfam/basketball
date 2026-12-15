import { addLine, emptyLine, type Shot, type StatLine } from "./game";
import { derive, fix } from "./derive";
import { matchRoster, type RosterEntry } from "./roster-match";
import type { SeasonAnalysis } from "./season";
import { DEFAULT_FILTER, filterShots, summarize, zoneStats, type ShotFilter } from "./shots";
import { ZONES, type ZoneId } from "./zones";

/*
 * The data behind the player meeting screen. Everything here is plain numbers so the whole screen can
 * re-cut itself in the browser (another player, the last five games) without a round trip. Minutes and
 * plus-minus are deliberately absent: nothing in this file reads them.
 */

export interface MeetingGame {
  key: string;
  opponent: string;
  date: string | null;
  location: "home" | "away" | "neutral" | null;
  result: "W" | "L" | "T";
  us: number;
  opp: number;
}

export interface MeetingPlayer {
  id: string;
  jersey: string;
  /** As it appears in the game log, "R. Smith". */
  name: string;
  /** Roster name when the roster has him, otherwise the log name. */
  fullName: string;
  /** Full first name from the roster, otherwise the initial from the log. */
  first: string;
  games: { key: string; line: StatLine }[];
}

export interface MeetingInput {
  /** Oldest first. */
  games: MeetingGame[];
  players: MeetingPlayer[];
  /** Our shots only. */
  shots: Shot[];
}

export function meetingInput(s: SeasonAnalysis, roster: RosterEntry[] = []): MeetingInput {
  const matched = new Map(matchRoster(s.players.map((p) => ({ id: p.id, jersey: p.jersey, name: p.name })), roster).map((m) => [m.player.id, m.member]));
  const jerseyNo = (j: string) => (/^\d+$/.test(j) ? Number(j) : 999);
  return {
    games: s.games.map((g) => ({ key: g.key, opponent: g.opponent, date: g.date, location: g.location, result: g.result, us: g.us, opp: g.opp })),
    players: s.players
      .filter((p) => p.line.gp > 0)
      .map((p) => {
        const full = matched.get(p.id)?.name.trim() || p.name;
        return { id: p.id, jersey: p.jersey, name: p.name, fullName: full, first: full.split(/\s+/)[0], games: p.games.filter((g) => g.line.gp > 0) };
      })
      .sort((a, b) => jerseyNo(a.jersey) - jerseyNo(b.jersey) || a.name.localeCompare(b.name)),
    shots: s.games.flatMap((g) => g.shots.filter((x) => x.side === 0).map((x) => ({ ...x, lineup: [] }))),
  };
}

export type Window = "all" | "last5" | "last3";

export const WINDOWS: { value: Window; label: string }[] = [
  { value: "all", label: "Whole season" },
  { value: "last5", label: "Last 5 games" },
  { value: "last3", label: "Last 3 games" },
];

/** Keys of the team games inside the window. The window is the team's last N games, so every player is cut the same way. */
export function windowKeys(games: MeetingGame[], w: Window): Set<string> {
  const n = w === "all" ? games.length : w === "last5" ? 5 : 3;
  return new Set(games.slice(-n).map((g) => g.key));
}

const sum = (lines: StatLine[]) => lines.reduce(addLine, emptyLine());

/** A player's season line over the games in the window. */
export function playerLine(p: MeetingPlayer, keys: Set<string>): StatLine {
  return sum(p.games.filter((g) => keys.has(g.key)).map((g) => g.line));
}

const ordinal = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

/* ---------- compared with the team ---------- */

interface Def {
  key: string;
  label: string;
  term?: string;
  better: "high" | "low";
  value: (l: StatLine) => number | null;
  /** Whether a line is big enough to rank. n = team games in the window. */
  enough: (l: StatLine, n: number) => boolean;
  fmt: (v: number) => string;
  detail: (l: StatLine) => string;
  /** Plain-language label that reads inside a sentence. */
  name: string;
}

const perGame = (f: (l: StatLine) => number) => (l: StatLine) => (l.gp > 0 ? f(l) / l.gp : null);
const oneDp = (v: number) => v.toFixed(1);
const p0 = (v: number) => `${Math.round(v * 100)}%`;
const p1 = (v: number) => `${(v * 100).toFixed(1)}%`;

/** A line is worth ranking on volume stats once he has played at least half the games the busiest player has. */
const enoughGames = (l: StatLine, n: number) => l.gp >= Math.max(1, Math.ceil(n / 2));

const DEFS: Def[] = [
  { key: "pts", label: "Points", term: "pts", name: "scoring", better: "high", value: perGame((l) => l.pts), enough: enoughGames, fmt: oneDp, detail: (l) => `${l.pts} total` },
  { key: "reb", label: "Rebounds", term: "reb", name: "rebounding volume", better: "high", value: perGame((l) => l.oreb + l.dreb), enough: enoughGames, fmt: oneDp, detail: (l) => `${l.oreb + l.dreb} total` },
  { key: "ast", label: "Assists", term: "ast", name: "passing", better: "high", value: perGame((l) => l.ast), enough: enoughGames, fmt: oneDp, detail: (l) => `${l.ast} total` },
  { key: "stl", label: "Steals", term: "stl", name: "steals", better: "high", value: perGame((l) => l.stl), enough: enoughGames, fmt: oneDp, detail: (l) => `${l.stl} total` },
  { key: "blk", label: "Blocks", term: "blk", name: "shot blocking", better: "high", value: perGame((l) => l.blk), enough: enoughGames, fmt: oneDp, detail: (l) => `${l.blk} total` },
  { key: "fg", label: "FG%", term: "fgpct", name: "shooting from the field", better: "high", value: (l) => derive(l).fgPct, enough: (l, n) => l.fga >= Math.max(8, 0.8 * n), fmt: p0, detail: (l) => `${l.fgm}-${l.fga}` },
  { key: "tp", label: "3P%", term: "tppct", name: "three-point shooting", better: "high", value: (l) => derive(l).tpPct, enough: (l, n) => l.tpa >= Math.max(5, 0.4 * n), fmt: p0, detail: (l) => `${l.tpm}-${l.tpa}` },
  { key: "ft", label: "FT%", term: "ftpct", name: "free throw shooting", better: "high", value: (l) => derive(l).ftPct, enough: (l, n) => l.fta >= Math.max(5, 0.4 * n), fmt: p0, detail: (l) => `${l.ftm}-${l.fta}` },
  { key: "ts", label: "TS%", term: "ts", name: "scoring efficiency", better: "high", value: (l) => derive(l).ts, enough: (l, n) => l.fga + 0.44 * l.fta >= Math.max(8, 0.8 * n), fmt: p1, detail: (l) => `${fix(derive(l).pps, 2)} pts a shot` },
  { key: "astto", label: "AST/TO", name: "taking care of the ball while passing", better: "high", value: (l) => derive(l).astTov, enough: (l, n) => l.ast + l.tov >= Math.max(6, 0.5 * n), fmt: (v) => v.toFixed(2), detail: (l) => `${l.ast} ast, ${l.tov} to` },
  { key: "tov", label: "TO%", term: "tovpct", name: "ball security", better: "low", value: (l) => derive(l).tovPct, enough: (l) => l.tp >= 60, fmt: p1, detail: (l) => `${l.tov} turnovers` },
  { key: "rebpct", label: "REB%", term: "rebpct", name: "rebounding the misses that happen", better: "high", value: (l) => derive(l).rebPct, enough: (l, n) => l.ro + l.rd >= Math.max(20, 2 * n), fmt: p1, detail: (l) => `${l.oreb + l.dreb} of ${l.ro + l.rd} misses` },
];

export interface Compared {
  key: string;
  label: string;
  term?: string;
  name: string;
  better: "high" | "low";
  value: number | null;
  display: string;
  detail: string;
  teamAvg: number | null;
  teamDisplay: string;
  /** 1 is best on the team. Null when he is not big enough a sample to rank or the pool is too small. */
  rank: number | null;
  /** How many players share his value, himself included. */
  ties: number;
  of: number;
  /** Where he sits between the worst (0) and best (1) qualifying player, with better always to the right. */
  pos: number | null;
  /** Where the team average sits on that same 0 to 1 line. */
  avgPos: number | null;
  tier: "top" | "mid" | "bottom" | null;
}

export function compare(input: MeetingInput, playerId: string, keys: Set<string>): Compared[] {
  const n = keys.size;
  const lines = new Map(input.players.map((p) => [p.id, playerLine(p, keys)]));
  const mine = lines.get(playerId);
  if (!mine) return [];
  return DEFS.map((d): Compared => {
    const pool = [...lines.entries()].filter(([, l]) => l.gp > 0 && d.enough(l, n));
    const values = pool.map(([id, l]) => ({ id, v: d.value(l) })).filter((x): x is { id: string; v: number } => x.v !== null);
    const mv = d.value(mine);
    const qualifies = d.enough(mine, n) && mv !== null;
    const poolLine = sum(pool.map(([, l]) => l));
    const teamAvg = pool.length ? d.value(poolLine) : null;
    const base = {
      key: d.key,
      label: d.label,
      term: d.term,
      name: d.name,
      better: d.better,
      value: mv,
      display: mv === null ? "–" : d.fmt(mv),
      detail: mv === null ? "" : d.detail(mine),
      teamAvg,
      teamDisplay: teamAvg === null ? "–" : d.fmt(teamAvg),
    };
    if (!qualifies || values.length < 4) return { ...base, rank: null, ties: 0, of: values.length, pos: null, avgPos: null, tier: null };
    const goodness = (v: number) => (d.better === "high" ? v : -v);
    const mg = goodness(mv!);
    const above = values.filter((x) => goodness(x.v) > mg + 1e-12).length;
    const ties = values.filter((x) => Math.abs(goodness(x.v) - mg) <= 1e-12).length;
    const rank = 1 + above;
    // A tie sits in the middle of the players who share it, so a value half the team has is not a top spot.
    const mid = above + (ties + 1) / 2;
    const gs = values.map((x) => goodness(x.v));
    const lo = Math.min(...gs);
    const hi = Math.max(...gs);
    const at = (g: number) => (hi > lo ? (g - lo) / (hi - lo) : 0.5);
    const third = Math.ceil(values.length / 3);
    return {
      ...base,
      rank,
      ties,
      of: values.length,
      pos: at(mg),
      avgPos: teamAvg === null ? null : at(goodness(teamAvg)),
      tier: mid <= third ? "top" : mid > values.length - third ? "bottom" : "mid",
    };
  });
}

export function sentenceFor(c: Compared, withRank = true): string {
  const where = c.rank === null || !withRank ? "" : `, ${c.ties > 1 ? "tied for " : ""}${ordinal(c.rank)} of ${c.of} on the team`;
  return `${c.display} ${c.label}${where}`;
}

/** The three clearest strengths and the three clearest places to grow, by how far up or down the team he sits. */
export function strengthsAndGrowth(rows: Compared[]): { strengths: Compared[]; growth: Compared[] } {
  const ranked = rows.filter((r) => r.rank !== null && r.pos !== null);
  const strengths = ranked.filter((r) => r.tier === "top").sort((a, b) => b.pos! - a.pos! || a.rank! - b.rank!).slice(0, 3);
  const growth = ranked.filter((r) => r.tier === "bottom").sort((a, b) => a.pos! - b.pos! || b.rank! - a.rank!).slice(0, 3);
  return { strengths, growth };
}

/* ---------- trend ---------- */

export type TrendKey = "pts" | "reb" | "ast" | "stl" | "blk" | "tov" | "fg" | "tp" | "ft";

export interface TrendDef {
  key: TrendKey;
  label: string;
  kind: "count" | "pct";
  better: "high" | "low";
}

export const TRENDS: TrendDef[] = [
  { key: "pts", label: "Points", kind: "count", better: "high" },
  { key: "reb", label: "Rebounds", kind: "count", better: "high" },
  { key: "ast", label: "Assists", kind: "count", better: "high" },
  { key: "stl", label: "Steals", kind: "count", better: "high" },
  { key: "blk", label: "Blocks", kind: "count", better: "high" },
  { key: "tov", label: "Turnovers", kind: "count", better: "low" },
  { key: "fg", label: "FG%", kind: "pct", better: "high" },
  { key: "tp", label: "3P%", kind: "pct", better: "high" },
  { key: "ft", label: "FT%", kind: "pct", better: "high" },
];

const parts = (l: StatLine, k: TrendKey): { v: number; made?: number; att?: number } => {
  switch (k) {
    case "reb": return { v: l.oreb + l.dreb };
    case "fg": return { v: l.fga ? l.fgm / l.fga : 0, made: l.fgm, att: l.fga };
    case "tp": return { v: l.tpa ? l.tpm / l.tpa : 0, made: l.tpm, att: l.tpa };
    case "ft": return { v: l.fta ? l.ftm / l.fta : 0, made: l.ftm, att: l.fta };
    default: return { v: l[k] };
  }
};

export interface TrendPoint {
  key: string;
  opponent: string;
  date: string | null;
  result: "W" | "L" | "T";
  /** Null when a percentage stat had no attempts that game. */
  value: number | null;
  made?: number;
  att?: number;
}

export interface Trend {
  def: TrendDef;
  points: TrendPoint[];
  /** The average across the games shown: a mean for counting stats, makes over attempts for percentages. */
  average: number | null;
  /** Three-game rolling value at each point, same length as points. */
  rolling: (number | null)[];
  read: { recent: number; before: number; dir: "up" | "down" | "flat"; good: boolean | null } | null;
}

function aggregate(def: TrendDef, pts: TrendPoint[]): number | null {
  if (def.kind === "count") return pts.length ? pts.reduce((a, p) => a + (p.value ?? 0), 0) / pts.length : null;
  const att = pts.reduce((a, p) => a + (p.att ?? 0), 0);
  return att ? pts.reduce((a, p) => a + (p.made ?? 0), 0) / att : null;
}

export function trend(input: MeetingInput, playerId: string, keys: Set<string>, k: TrendKey): Trend | null {
  const def = TRENDS.find((t) => t.key === k)!;
  const p = input.players.find((x) => x.id === playerId);
  if (!p) return null;
  const gameOf = new Map(input.games.map((g) => [g.key, g]));
  const points: TrendPoint[] = p.games
    .filter((g) => keys.has(g.key) && gameOf.has(g.key))
    .map((g) => {
      const m = gameOf.get(g.key)!;
      const x = parts(g.line, k);
      return { key: g.key, opponent: m.opponent, date: m.date, result: m.result, value: def.kind === "pct" && !x.att ? null : x.v, made: x.made, att: x.att };
    });
  const rolling = points.map((_, i) => (i < 2 ? null : aggregate(def, points.slice(i - 2, i + 1))));
  let read: Trend["read"] = null;
  if (points.length >= 6) {
    const recent = aggregate(def, points.slice(-3));
    const before = aggregate(def, points.slice(0, -3));
    if (recent !== null && before !== null) {
      const tol = def.kind === "pct" ? 0.04 : Math.max(0.3, Math.abs(before) * 0.1);
      const dir = recent - before > tol ? "up" : before - recent > tol ? "down" : "flat";
      read = { recent, before, dir, good: dir === "flat" ? null : (dir === "up") === (def.better === "high") };
    }
  }
  return { def, points, average: aggregate(def, points), rolling, read };
}

/* ---------- highs and share of the team ---------- */

export interface High {
  label: string;
  value: number;
  opponent: string;
  date: string | null;
}

export function seasonHighs(input: MeetingInput, playerId: string, keys: Set<string>): High[] {
  const p = input.players.find((x) => x.id === playerId);
  if (!p) return [];
  const gameOf = new Map(input.games.map((g) => [g.key, g]));
  const stats: [string, (l: StatLine) => number][] = [
    ["Points", (l) => l.pts],
    ["Rebounds", (l) => l.oreb + l.dreb],
    ["Assists", (l) => l.ast],
    ["Steals", (l) => l.stl],
    ["Blocks", (l) => l.blk],
    ["Threes made", (l) => l.tpm],
  ];
  const out: High[] = [];
  for (const [label, f] of stats) {
    let best: High | null = null;
    for (const g of p.games) {
      if (!keys.has(g.key)) continue;
      const v = f(g.line);
      const m = gameOf.get(g.key);
      if (m && v > 0 && (!best || v > best.value)) best = { label, value: v, opponent: m.opponent, date: m.date };
    }
    if (best) out.push(best);
  }
  return out;
}

export interface Share {
  label: string;
  mine: number;
  team: number;
  share: number | null;
}

/** What slice of the team's totals he supplied while he was in the lineup for these games. */
export function teamShare(input: MeetingInput, playerId: string, keys: Set<string>): Share[] {
  const all = sum(input.players.map((p) => playerLine(p, keys)));
  const me = input.players.find((p) => p.id === playerId);
  if (!me) return [];
  const l = playerLine(me, keys);
  const row = (label: string, f: (x: StatLine) => number): Share => ({ label, mine: f(l), team: f(all), share: f(all) > 0 ? f(l) / f(all) : null });
  return [
    row("Points", (x) => x.pts),
    row("Shots taken", (x) => x.fga),
    row("Assists", (x) => x.ast),
    row("Rebounds", (x) => x.oreb + x.dreb),
    row("Steals", (x) => x.stl),
    row("Turnovers", (x) => x.tov),
  ];
}

/* ---------- shooting ---------- */

export interface ZoneRow {
  id: ZoneId;
  label: string;
  att: number;
  made: number;
  pct: number | null;
  /** His share of his own shots that came from here. */
  freq: number;
  /** The rest of the team's FG% from the same spot. */
  teamPct: number | null;
  teamAtt: number;
}

export interface SituationRow {
  label: string;
  att: number;
  made: number;
  pct: number | null;
}

export interface ShootingRead {
  shots: Shot[];
  total: ReturnType<typeof summarize>;
  zones: ZoneRow[];
  profile: { label: string; att: number; freq: number }[];
  situations: { title: string; rows: SituationRow[] }[];
}

export function playerShots(input: MeetingInput, playerId: string, keys: Set<string>): Shot[] {
  return input.shots.filter((s) => s.p === playerId && keys.has(s.game));
}

export function shooting(input: MeetingInput, playerId: string, keys: Set<string>): ShootingRead {
  const shots = playerShots(input, playerId, keys);
  const rest = input.shots.filter((s) => s.p !== playerId && keys.has(s.game));
  const mine = zoneStats(shots);
  const others = zoneStats(rest);
  const zones: ZoneRow[] = ZONES.map((z) => {
    const m = mine.find((x) => x.id === z.id)!;
    const o = others.find((x) => x.id === z.id)!;
    return { id: z.id, label: z.label, att: m.att, made: m.made, pct: m.pct, freq: m.freq, teamPct: o.pct, teamAtt: o.att };
  });
  const grp = (label: string, ids: ZoneId[]) => {
    const att = zones.filter((z) => ids.includes(z.id)).reduce((a, z) => a + z.att, 0);
    return { label, att, freq: shots.length ? att / shots.length : 0 };
  };
  const profile = [grp("At the rim", ["rim"]), grp("Paint", ["paint"]), grp("Mid-range", ["mid-l", "mid-c", "mid-r"]), grp("Threes", ["c3-l", "w3-l", "t3", "w3-r", "c3-r"])];

  const cut = (label: string, f: Partial<ShotFilter>): SituationRow => {
    const s = summarize(filterShots(shots, { ...DEFAULT_FILTER, ...f }, () => ""));
    return { label, att: s.att, made: s.made, pct: s.att ? s.made / s.att : null };
  };
  const hasOT = shots.some((s) => s.q > 4);
  const situations = [
    { title: "By score", rows: [cut("Leading", { margin: "ahead" }), cut("Trailing", { margin: "behind" }), cut("Tied", { margin: "tied" }), cut("Within 5", { margin: "close" }), cut("Clutch", { margin: "clutch" })] },
    { title: "By quarter", rows: [1, 2, 3, 4, ...(hasOT ? [5] : [])].map((q) => cut(q === 5 ? "OT" : `Q${q}`, { periods: [q] })) },
    { title: "How the shot came", rows: [cut("Off a pass", { assisted: "assisted" }), cut("Created it himself", { assisted: "unassisted" }), cut("Twos", { type: "2" }), cut("Threes", { type: "3" })] },
  ];
  return { shots, total: summarize(shots), zones, profile, situations };
}

/** One line of plain talk about a zone, only when the sample is big enough to mean something. */
export function zoneNotes(rows: ZoneRow[]): { hot: ZoneRow[]; cold: ZoneRow[] } {
  const ok = rows.filter((z) => z.att >= 5 && z.pct !== null && z.teamPct !== null && z.teamAtt >= 8);
  const gap = (z: ZoneRow) => (z.pct ?? 0) - (z.teamPct ?? 0);
  return {
    hot: ok.filter((z) => gap(z) >= 0.08).sort((a, b) => gap(b) - gap(a)).slice(0, 2),
    cold: ok.filter((z) => gap(z) <= -0.08).sort((a, b) => gap(a) - gap(b)).slice(0, 2),
  };
}
