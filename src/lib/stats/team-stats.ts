import { teamRates } from "./derive";
import { totalSeconds, timeLabel } from "./describe";
import { addChance, chancePoints, emptyChance } from "./periods";
import type { GameAnalysis, StatLine } from "./game";
import type { SeasonAnalysis } from "./season";

/** A kill shot is a run of this many unanswered points. */
export const KILL_SHOT = 10;

export interface KillShot {
  gameKey: string;
  opponent: string;
  date: string | null;
  /** 0 = ours, 1 = theirs. */
  side: 0 | 1;
  pts: number;
  /** Where the run ended, e.g. "Q3 4:12". */
  when: string;
  /** Score before and after, ours first. */
  from: [number, number];
  to: [number, number];
}

export function killShotsOf(g: GameAnalysis): KillShot[] {
  return g.runs
    .filter((r) => r.pts >= KILL_SHOT)
    .map((r) => {
      const a = g.flow[Math.max(0, r.from - 1)];
      const b = g.flow[r.to];
      return { gameKey: g.key, opponent: g.opponent, date: g.date, side: r.side, pts: r.pts, when: timeLabel(g.log, b), from: [a.us, a.opp] as [number, number], to: [b.us, b.opp] as [number, number] };
    });
}

export interface KillShotSummary {
  list: KillShot[];
  for: number;
  against: number;
  /** Games in which we landed at least one. */
  gamesWith: number;
  /** Longest run each way. */
  best: { for: number; against: number };
}

export function killShots(games: GameAnalysis[]): KillShotSummary {
  const list = games.flatMap(killShotsOf);
  const ours = list.filter((k) => k.side === 0);
  const theirs = list.filter((k) => k.side === 1);
  return {
    list,
    for: ours.length,
    against: theirs.length,
    gamesWith: new Set(ours.map((k) => k.gameKey)).size,
    best: { for: Math.max(0, ...ours.map((k) => k.pts)), against: Math.max(0, ...theirs.map((k) => k.pts)) },
  };
}

export interface ProfileRow {
  key: string;
  label: string;
  hint: string;
  us: number | null;
  opp: number | null;
  kind: "pct" | "num";
  /** Which direction is good for us; null when neither is (pace). */
  good: "high" | "low" | null;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);

export interface TeamProfile {
  rows: ProfileRow[];
  /** Possessions per 24 minutes, both teams averaged. */
  pace: number | null;
  /** Expected win share from points for and against (exponent 11.5, as KenPom uses). */
  pythag: number | null;
  net: number | null;
}

/** The team-level numbers a KenPom page leads with, from our own games only (no league adjustment). */
export function teamProfile(s: SeasonAnalysis): TeamProfile {
  const u: StatLine = s.team;
  const o: StatLine = s.oppTeam;
  const r = teamRates(u, o);
  const secs = s.games.reduce((a, g) => a + (g.windowSec ?? totalSeconds(g.log)), 0);
  const pace = secs > 0 ? (((r.us.poss + r.opp.poss) / 2) * 1440) / secs : null;
  const chance = s.games.map((g) => chancePoints(g)).reduce(addChance, emptyChance());
  const gn = Math.max(1, s.games.length);
  const two = (l: StatLine) => div(l.fgm - l.tpm, l.fga - l.tpa);
  const row = (key: string, label: string, hint: string, us: number | null, opp: number | null, kind: ProfileRow["kind"], good: ProfileRow["good"]): ProfileRow => ({ key, label, hint, us, opp, kind, good });

  const rows: ProfileRow[] = [
    row("ortg", "Points per 100 possessions", "Offensive and defensive efficiency", r.us.ortg, r.opp.ortg, "num", "high"),
    row("efg", "Effective FG%", "Shooting, with threes counted extra", r.us.efg, r.opp.efg, "pct", "high"),
    row("tov", "Turnover rate", "Turnovers per possession used", r.us.tovPct, r.opp.tovPct, "pct", "low"),
    row("orb", "Offensive rebound %", "Share of missed shots grabbed", r.us.orbPct, r.opp.orbPct, "pct", "high"),
    row("ftr", "Free throw rate", "Free throw attempts per shot", r.us.ftRate, r.opp.ftRate, "pct", "high"),
    row("sc", "Second-chance points per game", "Points on the possession after an offensive rebound", chance.us.second / gn, chance.opp.second / gn, "num", "high"),
    row("pot", "Points off turnovers per game", "Points on the possession after a turnover or steal", chance.us.offTov / gn, chance.opp.offTov / gn, "num", "high"),
    row("p3r", "Three-point rate", "Share of shots that are threes", div(u.tpa, u.fga), div(o.tpa, o.fga), "pct", null),
    row("p3", "3P%", "", div(u.tpm, u.tpa), div(o.tpm, o.tpa), "pct", "high"),
    row("p2", "2P%", "", two(u), two(o), "pct", "high"),
    row("ft", "FT%", "", div(u.ftm, u.fta), div(o.ftm, o.fta), "pct", "high"),
    row("ast", "Assist rate", "Share of made shots that were assisted (EasyStats does not log opponent assists)", div(u.ast, u.fgm), o.ast > 0 ? div(o.ast, o.fgm) : null, "pct", "high"),
    row("stl", "Steal rate", "Steals per opponent possession", div(u.stl, r.opp.poss), div(o.stl, r.us.poss), "pct", "high"),
    row("blk", "Block rate", "Blocks per opponent two-point attempt", div(u.blk, o.fga - o.tpa), div(o.blk, u.fga - u.tpa), "pct", "high"),
  ];

  const e = 11.5;
  const pythag = s.pf + s.pa > 0 ? s.pf ** e / (s.pf ** e + s.pa ** e) : null;
  return { rows, pace, pythag, net: r.us.ortg !== null && r.opp.ortg !== null ? r.us.ortg - r.opp.ortg : null };
}
