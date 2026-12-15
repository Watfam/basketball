import { addLine, bump, emptyLine, missEnd, possWeight, type GameAnalysis, type StatLine } from "./game";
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
  const evs = g.log.events;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    if (!inPeriod(id, e.q)) continue;
    const pts = pointsOf(e);
    const end = missEnd(evs, i);
    if (end) us[end === "o" ? "ro" : "rd"]++;
    if (e.s === 0 && (e.k === "oreb" || e.k === "dreb")) us.tb++;
    if (e.s === 0) {
      bump(us, e.k, e);
      us.tp += possWeight(e.k);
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
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!inPeriod(id, e.q)) continue;
    const end = missEnd(events, i);
    if (end) for (const pid of stints[e.l]?.players ?? []) lineOf(pid)[end === "o" ? "ro" : "rd"]++;
    if (e.s === 0 && (e.k === "oreb" || e.k === "dreb")) for (const pid of stints[e.l]?.players ?? []) lineOf(pid).tb++;
    const pts = pointsOf(e);
    if (pts > 0) {
      for (const pid of stints[e.l]?.players ?? []) {
        const l = lineOf(pid);
        if (e.s === 0) l.pf += pts;
        else l.pa += pts;
      }
    }
    if (e.s === 0) {
      const w = possWeight(e.k);
      if (w) for (const pid of stints[e.l]?.players ?? []) lineOf(pid).tp += w;
      if (e.p) bump(lineOf(e.p), e.k, e);
    }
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
  chance: ChancePoints;
}

/** Season (or any set of games) team totals for every period. */
export function teamByPeriod(games: GameAnalysis[]): PeriodColumn[] {
  return periodsFor(games).map((p) => {
    let us = emptyLine();
    let opp = emptyLine();
    let chance = emptyChance();
    let n = 0;
    for (const g of games) {
      if (!gameHasPeriod(g, p.id)) continue;
      chance = addChance(chance, chancePoints(g, p.id));
      const t = periodTeam(g, p.id);
      us = addLine(us, t.us);
      opp = addLine(opp, t.opp);
      n++;
    }
    return { id: p.id, label: p.label, games: n, us, opp, chance };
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

export interface SideChance {
  /** Points scored on the possession after an offensive rebound (putbacks, kick-outs, free throws). */
  second: number;
  /** Points scored on the possession after the other team's turnover or our steal. */
  offTov: number;
}

export interface ChancePoints {
  us: SideChance;
  opp: SideChance;
}

export const emptyChance = (): ChancePoints => ({ us: { second: 0, offTov: 0 }, opp: { second: 0, offTov: 0 } });

export function addChance(a: ChancePoints, b: ChancePoints): ChancePoints {
  return {
    us: { second: a.us.second + b.us.second, offTov: a.us.offTov + b.us.offTov },
    opp: { second: a.opp.second + b.opp.second, offTov: a.opp.offTov + b.opp.offTov },
  };
}

export type ChanceKind = "second" | "offTov";

/** For every event, which kind of chance (if any) a scoring play belongs to. Same walk as chancePoints. */
export function chanceTags(events: LogEvent[]): (ChanceKind | null)[] {
  const out: (ChanceKind | null)[] = events.map(() => null);
  let own: 0 | 1 | null = null;
  let kind: ChanceKind | null = null;
  let tail = false;
  let lastQ = 0;
  const reset = () => {
    own = null;
    kind = null;
    tail = false;
  };
  events.forEach((e, i) => {
    if (e.q !== lastQ) {
      reset();
      lastQ = e.q;
    }
    const s = e.s as 0 | 1;
    switch (e.k) {
      case "oreb":
        own = s;
        kind = "second";
        tail = false;
        return;
      case "stl":
        own = s;
        kind = "offTov";
        tail = false;
        return;
      case "tov":
        own = s === 0 ? 1 : 0;
        kind = "offTov";
        tail = false;
        return;
      case "dreb":
        reset();
        return;
      case "ast":
      case "blk":
        return;
    }
    if (own === s && kind && (!tail || e.k === "ft")) {
      out[i] = kind;
      if (e.k !== "ft" && e.m) tail = true;
    } else {
      reset();
    }
  });
  return out;
}

/**
 * Second-chance points and points off turnovers, found by following who has the ball through the play-by-play.
 * An offensive rebound or a forced turnover starts a "chance" that lasts until a made basket (an and-one free throw
 * still counts), a turnover, a defensive rebound or the other team shooting.
 */
export function chancePoints(g: GameAnalysis, id: PeriodId = "all"): ChancePoints {
  const out = emptyChance();
  const tags = chanceTags(g.log.events);
  g.log.events.forEach((e, i) => {
    const kind = tags[i];
    if (!kind) return;
    const pts = pointsOf(e);
    if (pts > 0 && inPeriod(id, e.q)) out[e.s === 0 ? "us" : "opp"][kind] += pts;
  });
  return out;
}
