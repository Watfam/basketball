import { analyzeGame, type GameAnalysis } from "./game";
import type { GameLog, LogEvent, Stint } from "./types";
import { winProbability } from "./winprob";

// A "situation" is the state of the game when something happened: how far ahead or behind we were, and how
// much of the game was left. Filtering by it lets the same stat views answer "what do we do when it matters".

export type Importance = "all" | "meaningful" | "close" | "clutch" | "garbage";
export type Lead = "all" | "leading" | "trailing" | "tied";
export interface Situation {
  importance: Importance;
  lead: Lead;
}

/** The game counts as decided once the side that is ahead has a better than 95% chance (and the margin is over 8). */
export const DECIDED_P = 0.02;
export const ALWAYS_LIVE = 8;
export const CLOSE_MARGIN = 5;
export const CLUTCH_SEC = 180;

export const IMPORTANCE: { id: Importance; label: string; blurb: string }[] = [
  { id: "all", label: "All play", blurb: "Every play of the game." },
  { id: "meaningful", label: "Meaningful", blurb: "The game was still in doubt: either side still had better than a 2% chance of winning, or the margin was 8 or less. Leaves out blowouts and garbage time." },
  { id: "close", label: "Close", blurb: "The margin was 5 or less, either way, at any point in the game." },
  { id: "clutch", label: "Clutch", blurb: "Fourth quarter or overtime, the last 3 minutes, with the margin at 5 or less." },
  { id: "garbage", label: "Garbage time", blurb: "The game was decided: a lead of 9 or more that the model gives better than a 98% chance of holding, either way." },
];

export const LEADS: { id: Lead; label: string; blurb: string }[] = [
  { id: "all", label: "Any score", blurb: "" },
  { id: "leading", label: "Leading", blurb: "We were ahead when the play happened." },
  { id: "trailing", label: "Trailing", blurb: "We were behind when the play happened." },
  { id: "tied", label: "Tied", blurb: "The score was level when the play happened." },
];

export const ALL_PLAY: Situation = { importance: "all", lead: "all" };

export const isActive = (s: Situation) => s.importance !== "all" || s.lead !== "all";

export function parseSituation(sit: string | undefined, lead: string | undefined): Situation {
  return {
    importance: IMPORTANCE.some((i) => i.id === sit) ? (sit as Importance) : "all",
    lead: LEADS.some((l) => l.id === lead) ? (lead as Lead) : "all",
  };
}

/** "Meaningful, leading" for headings and notes. */
export function describeSituation(s: Situation): string {
  const parts: string[] = [];
  if (s.importance !== "all") parts.push(IMPORTANCE.find((i) => i.id === s.importance)!.label.toLowerCase());
  if (s.lead !== "all") parts.push(s.lead === "tied" ? "score tied" : s.lead);
  return parts.join(", ") || "all play";
}

export interface PlayState {
  /** Our lead going into the play (negative when behind). */
  margin: number;
  /** Period: 1-4, 5+ overtime. */
  q: number;
  /** Seconds left in regulation, or in this overtime period. */
  left: number;
}

const decided = (margin: number, left: number, q: number) => {
  if (Math.abs(margin) <= ALWAYS_LIVE) return false;
  const p = winProbability(margin, left, 0, q > 4);
  return p >= 1 - DECIDED_P || p <= DECIDED_P;
};

export function inSituation(s: Situation, st: PlayState): boolean {
  const { margin, q, left } = st;
  if (s.lead === "leading" && margin <= 0) return false;
  if (s.lead === "trailing" && margin >= 0) return false;
  if (s.lead === "tied" && margin !== 0) return false;
  switch (s.importance) {
    case "meaningful":
      return !decided(margin, left, q);
    case "garbage":
      return decided(margin, left, q);
    case "close":
      return Math.abs(margin) <= CLOSE_MARGIN;
    case "clutch":
      return q >= 4 && Math.abs(margin) <= CLOSE_MARGIN && left <= CLUTCH_SEC;
    default:
      return true;
  }
}

const pointsOf = (e: LogEvent) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

/** Seconds into the game for every event. Without a clock the plays in a period are spread evenly across it. */
export function eventElapsed(log: GameLog): number[] {
  const offsets: number[] = [];
  let acc = 0;
  for (const len of log.periodLen) {
    offsets.push(acc);
    acc += len;
  }
  const count: Record<number, number> = {};
  for (const e of log.events) count[e.q] = (count[e.q] ?? 0) + 1;
  const seen: Record<number, number> = {};
  return log.events.map((e) => {
    const base = offsets[e.q - 1] ?? 0;
    const len = log.periodLen[e.q - 1] ?? 360;
    if (log.hasClock && e.c !== null) return Math.min(acc, base + (len - e.c));
    seen[e.q] = (seen[e.q] ?? 0) + 1;
    return base + (len * seen[e.q]) / (count[e.q] || 1);
  });
}

interface Sub {
  a: number;
  b: number;
  idx: number;
}

/**
 * The same game, keeping only what happened in the chosen situation. Every number downstream (player lines,
 * team totals, shots, lineup ratings, minutes, plus-minus) is rebuilt from those plays, and floor time is cut
 * to just the stretches that were in the situation. Shots keep the true score going in.
 */
export function situationGame(g: GameAnalysis, sit: Situation): GameAnalysis {
  if (!isActive(sit)) return g;
  const log = g.log;
  const offsets: number[] = [];
  let totalSec = 0;
  for (const len of log.periodLen) {
    offsets.push(totalSec);
    totalSec += len;
  }
  const regSec = log.periodLen.slice(0, 4).reduce((a, b) => a + b, 0);
  const leftAt = (q: number, tau: number) => (q > 4 ? Math.max(0, (log.periodLen[q - 1] ?? 180) - (tau - (offsets[q - 1] ?? 0))) : Math.max(0, regSec - tau));
  const periodAt = (tau: number) => {
    let q = 1;
    for (let i = 0; i < offsets.length; i++) if (tau >= offsets[i]) q = i + 1;
    return q;
  };

  const elapsed = eventElapsed(log);
  const marginBefore: number[] = [];
  const keep: boolean[] = [];
  let us = 0;
  let opp = 0;
  log.events.forEach((e, i) => {
    const m = us - opp;
    marginBefore.push(m);
    keep.push(inSituation(sit, { margin: m, q: e.q, left: leftAt(e.q, elapsed[i]) }));
    const pts = pointsOf(e);
    if (e.s === 0) us += pts;
    else opp += pts;
  });

  // Which whole seconds of the clock were in the situation (timed games only).
  let inWin: boolean[] | null = null;
  let winSec = 0;
  if (log.hasClock) {
    inWin = [];
    let k = 0;
    let m = 0;
    for (let s = 0; s < totalSec; s++) {
      while (k < log.events.length && Math.floor(elapsed[k]) < s) {
        const e = log.events[k];
        m += e.s === 0 ? pointsOf(e) : -pointsOf(e);
        k++;
      }
      const q = periodAt(s);
      const ok = inSituation(sit, { margin: m, q, left: leftAt(q, s) });
      inWin.push(ok);
      if (ok) winSec++;
    }
  }

  const stints: Stint[] = [];
  const subs: Sub[][] = log.stints.map(() => []);
  const clockAt = (q: number, tau: number) => (log.periodLen[q - 1] ?? 360) - (tau - (offsets[q - 1] ?? 0));
  if (inWin) {
    log.stints.forEach((st, si) => {
      if (st.start === null || st.end === null) return;
      const base = offsets[st.q - 1] ?? 0;
      const len = log.periodLen[st.q - 1] ?? 360;
      const a = base + (len - st.start);
      const b = base + (len - st.end);
      let from = -1;
      for (let s = Math.floor(a); s <= Math.ceil(b); s++) {
        const live = s < b && s >= a && inWin![s] === true;
        if (live && from < 0) from = s;
        if (!live && from >= 0) {
          const lo = Math.max(a, from);
          const hi = Math.min(b, s);
          subs[si].push({ a: lo, b: hi, idx: stints.length });
          stints.push({ q: st.q, start: clockAt(st.q, lo), end: clockAt(st.q, hi), players: st.players });
          from = -1;
        }
      }
    });
  }

  const remap = new Map<number, number>();
  const stintFor = (orig: number, tau: number, q: number): number => {
    const st = log.stints[orig];
    if (!st) return orig;
    if (inWin && st.start !== null && st.end !== null) {
      const list = subs[orig];
      let best: Sub | null = null;
      let bestD = Infinity;
      for (const s of list) {
        const d = tau < s.a ? s.a - tau : tau > s.b ? tau - s.b : 0;
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (best) return best.idx;
      const idx = stints.length;
      stints.push({ q, start: clockAt(q, tau), end: clockAt(q, tau), players: st.players });
      list.push({ a: tau, b: tau, idx });
      return idx;
    }
    let idx = remap.get(orig);
    if (idx === undefined) {
      idx = stints.length;
      remap.set(orig, idx);
      stints.push({ ...st });
    }
    return idx;
  };

  const events: LogEvent[] = [];
  log.events.forEach((e, i) => {
    if (keep[i]) events.push({ ...e, l: stintFor(e.l, elapsed[i], e.q) });
  });

  const out = analyzeGame({ ...log, events, stints }, { key: g.key, gameId: g.gameId, location: g.location, box: null });
  const margin = new Map<number, number>();
  log.events.forEach((e, i) => margin.set(e.n, marginBefore[i]));
  out.shots = out.shots.map((s) => ({ ...s, margin: margin.get(s.n) ?? s.margin }));
  out.result = g.result;
  out.overtime = g.overtime;
  out.log = { ...log, events, stints };
  out.windowSec = inWin ? winSec : log.events.length ? totalSec * (events.length / log.events.length) : 0;
  if (inWin) out.team.sec = winSec * 5;
  return out;
}

export function situationGames(games: GameAnalysis[], sit: Situation): GameAnalysis[] {
  return isActive(sit) ? games.map((g) => situationGame(g, sit)) : games;
}

export interface Coverage {
  /** Share of game time that was in the situation, 0-1. */
  share: number;
  plays: number;
  playsAll: number;
}

export function coverage(original: GameAnalysis[], filtered: GameAnalysis[]): Coverage {
  const total = original.reduce((a, g) => a + g.log.periodLen.reduce((x, y) => x + y, 0), 0);
  const win = filtered.reduce((a, g) => a + (g.windowSec ?? g.log.periodLen.reduce((x, y) => x + y, 0)), 0);
  return {
    share: total > 0 ? win / total : 0,
    plays: filtered.reduce((a, g) => a + g.log.events.length, 0),
    playsAll: original.reduce((a, g) => a + g.log.events.length, 0),
  };
}
