import type { StatLine } from "./game";

const div = (a: number, b: number) => (b > 0 ? a / b : null);

export interface Derived {
  reb: number;
  fgPct: number | null;
  tpPct: number | null;
  ftPct: number | null;
  /** Effective FG%: counts threes as 1.5 shots. */
  efg: number | null;
  /** True shooting %. */
  ts: number | null;
  /** Points per shot attempt (FGA + 0.44 FTA). */
  pps: number | null;
  astTov: number | null;
  /** Possessions used: FGA + 0.44 FTA + TOV. */
  used: number;
  /** Turnovers per team possession while he was on the floor. */
  tovPct: number | null;
  /** His rebounds per missed shot, by either team, while he was on the floor. */
  rebPct: number | null;
  /** The same split by end: off our misses (offensive) and off theirs (defensive). */
  orbPctOn: number | null;
  drbPctOn: number | null;
  mpg: number | null;
}

/** Possessions a side played: each shot that did not get its own rebound, each turnover, and 0.44 of each free throw trip. */
export const possessions = (l: StatLine) => l.fga - l.oreb + l.tov + 0.44 * l.fta;

/** Turnovers per possession. Offensive rebounds are taken out of the possessions so a team that rebounds well is not flattered. */
export const tovRate = (l: StatLine) => div(l.tov, possessions(l));

export function derive(l: StatLine): Derived {
  return {
    reb: l.oreb + l.dreb,
    fgPct: div(l.fgm, l.fga),
    tpPct: div(l.tpm, l.tpa),
    ftPct: div(l.ftm, l.fta),
    efg: div(l.fgm + 0.5 * l.tpm, l.fga),
    ts: div(l.pts, 2 * (l.fga + 0.44 * l.fta)),
    pps: div(l.pts, l.fga + 0.44 * l.fta),
    astTov: div(l.ast, l.tov),
    used: l.fga + 0.44 * l.fta + l.tov,
    tovPct: div(l.tov, l.tp),
    rebPct: div(l.oreb + l.dreb, l.ro + l.rd),
    orbPctOn: div(l.oreb, l.ro),
    drbPctOn: div(l.dreb, l.rd),
    mpg: l.timedGp > 0 ? l.sec / 60 / l.timedGp : null,
  };
}

/**
 * How often our team came up with the board, as a share of every missed shot, with him on the floor and
 * with him off it. This catches what his own count cannot: the boxing out and positioning that lets a
 * teammate have the ball. Off is null until there are a few misses to judge from.
 */
export function teamReboundOnOff(team: StatLine, l: StatLine): { on: number | null; off: number | null; chancesOff: number } {
  const chancesOff = team.ro + team.rd - (l.ro + l.rd);
  return { on: div(l.tb, l.ro + l.rd), off: chancesOff >= 10 ? div(team.tb - l.tb, chancesOff) : null, chancesOff };
}

export type ViewMode = "total" | "game" | "per24";

export type CountingKey =
  | "pts" | "fgm" | "fga" | "tpm" | "tpa" | "ftm" | "fta" | "oreb" | "dreb" | "ast" | "stl" | "tov" | "blk" | "pf" | "pa" | "reb" | "pm";

export function counting(l: StatLine, k: CountingKey): number {
  if (k === "reb") return l.oreb + l.dreb;
  if (k === "pm") return l.pf - l.pa;
  return l[k];
}

/** A counting stat under a view: season total, per game, or per 24 minutes (null when minutes unknown). */
export function view(l: StatLine, k: CountingKey, mode: ViewMode): number | null {
  const v = counting(l, k);
  if (mode === "total") return v;
  if (mode === "game") return l.gp > 0 ? v / l.gp : null;
  return l.sec > 0 ? (v / (l.sec / 60)) * 24 : null;
}

export interface TeamRates {
  poss: number;
  /** Points per 100 possessions. */
  ortg: number | null;
  drtg: number | null;
  efg: number | null;
  tovPct: number | null;
  orbPct: number | null;
  ftRate: number | null;
}

export function teamRates(us: StatLine, opp: StatLine): { us: TeamRates; opp: TeamRates } {
  const side = (a: StatLine, b: StatLine): TeamRates => {
    const poss = possessions(a);
    return {
      poss,
      ortg: poss > 0 ? (a.pts / poss) * 100 : null,
      drtg: null,
      efg: div(a.fgm + 0.5 * a.tpm, a.fga),
      tovPct: div(a.tov, poss),
      orbPct: div(a.oreb, a.oreb + b.dreb),
      ftRate: div(a.fta, a.fga),
    };
  };
  const u = side(us, opp);
  const o = side(opp, us);
  u.drtg = o.ortg;
  o.drtg = u.ortg;
  return { us: u, opp: o };
}

export const pct = (v: number | null, digits = 0) => (v === null ? "–" : `${(v * 100).toFixed(digits)}%`);
export const fix = (v: number | null, digits = 1) => (v === null ? "–" : v.toFixed(digits));
export const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);
export const clock = (sec: number | null) => {
  if (sec === null) return "–";
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const minutes = (sec: number) => (sec / 60).toFixed(1);
