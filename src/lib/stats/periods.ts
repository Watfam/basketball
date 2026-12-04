import { addLine, bump, emptyLine, type GameAnalysis, type StatLine } from "./game";
import type { LogEvent } from "./types";

export type PeriodId = "q1" | "q2" | "q3" | "q4" | "h1" | "h2" | "ot" | "all";

export interface PeriodDef {
  id: PeriodId;
  label: string;
  /** Regulation periods that make it up; null for overtime and the whole game. */
  qs: number[] | null;
}

export const PERIODS: PeriodDef[] = [
  { id: "q1", label: "Q1", qs: [1] },
  { id: "q2", label: "Q2", qs: [2] },
  { id: "q3", label: "Q3", qs: [3] },
  { id: "q4", label: "Q4", qs: [4] },
  { id: "h1", label: "1st half", qs: [1, 2] },
  { id: "h2", label: "2nd half", qs: [3, 4] },
  { id: "ot", label: "OT", qs: null },
  { id: "all", label: "Full game", qs: null },
];

export const periodDef = (id: PeriodId): PeriodDef => PERIODS.find((p) => p.id === id) ?? PERIODS[PERIODS.length - 1];

/** Is period number q (1-4 regulation, 5+ overtime) part of this period? */
export function inPeriod(id: PeriodId, q: number): boolean {
  if (id === "all") return true;
  if (id === "ot") return q > 4;
  return periodDef(id).qs?.includes(q) ?? false;
}

/** Did this game reach the period? (A half counts once its first quarter was played.) */
export function gameHasPeriod(g: GameAnalysis, id: PeriodId): boolean {
  if (id === "all") return true;
  if (id === "ot") return g.log.periods > 4;
  const first = periodDef(id).qs?.[0] ?? 1;
  return g.log.periods >= first;
}

/** The periods worth showing for these games: overtime only appears when a game went to it. */
export function periodsFor(games: GameAnalysis[]): PeriodDef[] {
  return PERIODS.filter((p) => p.id !== "ot" || games.some((g) => g.log.periods > 4));
}

const pointsOf = (e: LogEvent) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

export interface PeriodTeam {
  us: StatLine;
  opp: StatLine;
}

/** Our and their team totals for one period of one game. gp is 1 when the game reached that period. */
export function periodTeam(g: GameAnalysis, id: PeriodId): PeriodTeam {
  if (id === "all") return { us: g.team, opp: g.oppTeam };
  const us = emptyLine();
  const opp = emptyLine();
  if (!gameHasPeriod(g, id)) return { us, opp };
  us.gp = 1;
  opp.gp = 1;
  for (const e of g.log.events) {
    if (!inPeriod(id, e.q)) continue;
    const pts = pointsOf(e);
    if (e.s === 0) {
      bump(us, e.k, e);
      us.pf += pts;
    } else {
      bump(opp, e.k, e);
      us.pa += pts;
    }
  }
  return { us, opp };
}

/** Each player's line for one period of one game: counting stats, minutes on the floor and team points while on. */
export function periodPlayers(g: GameAnalysis, id: PeriodId): Record<string, StatLine> {
  if (id === "all") return g.lines;
  const out: Record<string, StatLine> = {};
  const lineOf = (pid: string) => (out[pid] ??= { ...emptyLine(), gp: 1 });
  const { stints, events } = g.log;

  for (const st of stints) {
    if (!inPeriod(id, st.q) || st.start === null || st.end === null) continue;
    const dur = Math.max(0, st.start - st.end);
    for (const pid of st.players) lineOf(pid).sec += dur;
  }
  for (const e of events) {
    if (!inPeriod(id, e.q)) continue;
    const pts = pointsOf(e);
    if (pts > 0) {
      for (const pid of stints[e.l]?.players ?? []) {
        const l = lineOf(pid);
        if (e.s === 0) l.pf += pts;
        else l.pa += pts;
      }
    }
    if (e.s === 0 && e.p) bump(lineOf(e.p), e.k, e);
  }
  if (g.log.hasClock) for (const l of Object.values(out)) if (l.sec > 0) l.timedGp = 1;
  return out;
}

export interface PeriodColumn {
  id: PeriodId;
  label: string;
  /** Games that reached this period. */
  games: number;
  us: StatLine;
  opp: StatLine;
}

/** Season (or any set of games) team totals for every period. */
export function teamByPeriod(games: GameAnalysis[]): PeriodColumn[] {
  return periodsFor(games).map((p) => {
    let us = emptyLine();
    let opp = emptyLine();
    let n = 0;
    for (const g of games) {
      if (!gameHasPeriod(g, p.id)) continue;
      const t = periodTeam(g, p.id);
      us = addLine(us, t.us);
      opp = addLine(opp, t.opp);
      n++;
    }
    return { id: p.id, label: p.label, games: n, us, opp };
  });
}

export interface PeriodPlayerRow {
  id: string;
  jersey: string;
  name: string;
  line: StatLine;
}

const busy = (l: StatLine) => l.sec > 0 || l.fga + l.fta + l.oreb + l.dreb + l.ast + l.tov + l.stl + l.blk > 0;

/** Player lines for one period summed over the games (a player who did nothing in the period is left out). */
export function playersByPeriod(games: GameAnalysis[], id: PeriodId): PeriodPlayerRow[] {
  const rows = new Map<string, PeriodPlayerRow>();
  for (const g of games) {
    if (!gameHasPeriod(g, id)) continue;
    const meta = new Map(g.log.players.map((p) => [p.id, p]));
    for (const [pid, line] of Object.entries(periodPlayers(g, id))) {
      if (!busy(line)) continue;
      const m = meta.get(pid);
      const cur = rows.get(pid);
      if (cur) {
        cur.line = addLine(cur.line, line);
        if (m) {
          cur.jersey = m.jersey;
          cur.name = m.name;
        }
      } else rows.set(pid, { id: pid, jersey: m?.jersey ?? "", name: m?.name ?? pid, line: { ...line } });
    }
  }
  return [...rows.values()];
}
