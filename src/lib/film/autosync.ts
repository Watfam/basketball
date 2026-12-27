// Automatic lining up of the play-by-play with the video: a worker reads the scoreboard clock out of
// frames sampled from the game, and this turns those readings into anchors. A reading is only the clock
// face, so some are wrong (a segment lost to glare, a different board in view); the readings that make
// sense together are kept and the rest are thrown away. Pure functions, no network.

import type { GameLog } from "../stats/types";
import type { Anchor, Moment } from "./clips";

export interface ClockReading {
  /** Seconds into the video. */
  t: number;
  /** Seconds left on the game clock. */
  c: number;
}

export interface SyncPeriod {
  q: number;
  /** Clock readings kept for this period, in video order. */
  readings: ClockReading[];
}

export interface SyncResult {
  anchors: Anchor[];
  periods: SyncPeriod[];
  /** Readings kept after throwing out the ones that do not fit, of all readings given. */
  kept: number;
  given: number;
  /** Highlight moments that got a position, of all of them. */
  placed: number;
  total: number;
}

/** A clock can only drop as fast as the video plays, and (since it stops) never rise inside a period. */
const SLACK = 3;
/** The shortest break between two periods in the video, and the longest wait believed between two readings that bracket a play. */
const MIN_BREAK = 30;
const MAX_BRACKET = 45;
const STOP_TOLERANCE = 6;
/** How far past the first or last reading a play may sit and still be placed by running the clock on. */
const EDGE_REACH = 20;
const MIN_PER_PERIOD = 3;
/** A clock that sat still a long while with nothing read in between is rarely real; each second past this costs a bit of a reading's worth. */
const FREE_STOP = 20;
const STOP_COST = 0.02;

const stopCost = (a: ClockReading, b: ClockReading) => Math.max(0, b.t - a.t - (a.c - b.c) - FREE_STOP) * STOP_COST;

const compatible = (a: ClockReading, b: ClockReading) => {
  const drop = a.c - b.c;
  return drop >= 0 && drop <= b.t - a.t + SLACK;
};

/**
 * Splits readings into consecutive periods, each one a clock that only runs down, keeping as many readings as possible.
 * Returns one list per period (Q1 first); a period with too few readings comes back empty.
 */
export function splitPeriods(input: ClockReading[], periods: number, periodLen: number[]): ClockReading[][] {
  const r = [...input].sort((a, b) => a.t - b.t || b.c - a.c);
  const n = r.length;
  const out: ClockReading[][] = Array.from({ length: periods }, () => []);
  if (!n || periods < 1) return out;
  // best[k][j]: most readings kept, with reading j the last one of period k.
  const best: number[][] = Array.from({ length: periods }, () => new Array(n).fill(0));
  const eps = 1e-9;
  const from: ([number, number] | null)[][] = Array.from({ length: periods }, () => new Array(n).fill(null));
  for (let k = 0; k < periods; k++) {
    const cap = (periodLen[k] ?? periodLen[periodLen.length - 1] ?? 480) + SLACK;
    for (let j = 0; j < n; j++) {
      if (r[j].c > cap) continue;
      let top = 0;
      let prev: [number, number] | null = null;
      for (let i = 0; i < j; i++) {
        if (best[k][i] > 0 && compatible(r[i], r[j])) {
          const v = best[k][i] - stopCost(r[i], r[j]);
          if (v > top + eps) {
            top = v;
            prev = [k, i];
          }
        }
        if (k > 0 && best[k - 1][i] > top + eps && r[j].t - r[i].t >= MIN_BREAK) {
          top = best[k - 1][i];
          prev = [k - 1, i];
        }
      }
      best[k][j] = top + 1;
      from[k][j] = prev;
    }
  }
  let end: [number, number] | null = null;
  let score = 0;
  for (let k = 0; k < periods; k++) {
    for (let j = 0; j < n; j++) {
      if (best[k][j] > score + eps) {
        score = best[k][j];
        end = [k, j];
      }
    }
  }
  let at = end;
  while (at) {
    out[at[0]].push(r[at[1]]);
    at = from[at[0]][at[1]];
  }
  for (const list of out) list.reverse();
  return out.map((l) => (l.length >= MIN_PER_PERIOD ? l : []));
}

/** Longest stoppage between two readings that is allowed to widen a shot's window. */
const MAX_SPREAD = 20;

export interface Located {
  /** The video second the clock reached this value. */
  at: number;
  /** Seconds the play could sit later than `at`: the clock stopped somewhere between the two readings around it. */
  spread: number;
}

/** Where a game clock value falls in the video, within one period's readings; null when the readings do not reach it closely enough. */
export function locate(readings: ClockReading[], c: number): Located | null {
  const n = readings.length;
  if (!n) return null;
  const first = readings[0];
  const last = readings[n - 1];
  if (c > first.c) return first.c - c >= -EDGE_REACH ? { at: Math.max(0, first.t - (c - first.c)), spread: 0 } : null;
  if (c < last.c) return last.c - c <= EDGE_REACH ? { at: last.t + (last.c - c), spread: 0 } : null;
  for (let i = 0; i < n - 1; i++) {
    const a = readings[i];
    const b = readings[i + 1];
    if (c > a.c || c < b.c) continue;
    if (a.c === b.c) {
      // The clock was stopped (a timeout or whistle): the play is somewhere in the stretch showing this value.
      let lo = i;
      while (lo > 0 && readings[lo - 1].c === c) lo--;
      return { at: readings[lo].t, spread: 0 };
    }
    const stop = b.t - a.t - (a.c - b.c);
    // A long gap is fine while the clock ran the whole way (the video and the clock moved together); it is a stoppage that makes the middle a guess.
    if (b.t - a.t > MAX_BRACKET && stop > STOP_TOLERANCE) return null;
    // Play stops after most plays (a make, a whistle), so the clock ran on from the earlier reading until it did; the stop after that is the spread.
    return { at: a.t + (a.c - c), spread: Math.min(MAX_SPREAD, Math.max(0, stop)) };
  }
  return null;
}

/** The video second a game clock value falls at, or null when the readings do not reach it closely enough. */
export const videoSecond = (readings: ClockReading[], c: number): number | null => locate(readings, c)?.at ?? null;

/** Anchors for every highlight moment the clock readings can place, leaving the ones already confirmed alone. */
export function syncFromClock(readings: ClockReading[], log: GameLog, moments: Moment[], existing: Anchor[] = []): SyncResult | { error: string } {
  if (!log.hasClock) return { error: "This game was tracked without a game clock, so there is nothing for the scoreboard to line up with." };
  const periods = Math.max(1, log.periods);
  const split = splitPeriods(readings, periods, log.periodLen);
  const kept = split.reduce((s, l) => s + l.length, 0);
  if (kept < MIN_PER_PERIOD) return { error: "Could not read the scoreboard clock well enough in this video." };
  const byN = new Map(log.events.map((e) => [e.n, e]));
  const have = new Set(existing.filter((a) => a.n !== null).map((a) => a.n));
  const anchors: Anchor[] = [];
  let placed = 0;
  for (const m of moments) {
    const e = byN.get(m.n);
    if (!e || e.c === null) continue;
    const list = split[e.q - 1];
    const at = list && list.length ? videoSecond(list, e.c) : null;
    if (at === null) continue;
    placed++;
    if (!have.has(m.n)) anchors.push({ sec: m.sec, at: Math.round(at * 10) / 10, n: m.n, auto: true });
  }
  return {
    anchors,
    periods: split.map((readings, i) => ({ q: i + 1, readings })),
    kept,
    given: readings.length,
    placed,
    total: moments.length,
  };
}

/** Lays proposed anchors over the ones a person pinned: pinned ones always win, earlier automatic ones are replaced. */
export function applyAutoAnchors(existing: Anchor[], proposed: Anchor[]): Anchor[] {
  const pinned = existing.filter((a) => !a.auto);
  const taken = new Set(pinned.filter((a) => a.n !== null).map((a) => a.n));
  return [...pinned, ...proposed.filter((a) => a.n !== null && !taken.has(a.n))].sort((x, y) => x.sec - y.sec);
}

/** Where each shot falls in the video straight from the scoreboard clock, for every shot (a miss as well as a make) the readings reach. */
export function shotTimes(readings: ClockReading[], log: GameLog, shots: { n: number }[]): Map<number, Located> {
  const out = new Map<number, Located>();
  if (!log.hasClock) return out;
  const split = splitPeriods(readings, Math.max(1, log.periods), log.periodLen);
  if (split.reduce((s, l) => s + l.length, 0) < MIN_PER_PERIOD) return out;
  const byN = new Map(log.events.map((e) => [e.n, e]));
  for (const s of shots) {
    const e = byN.get(s.n);
    if (!e || e.c === null) continue;
    const list = split[e.q - 1];
    const hit = list && list.length ? locate(list, e.c) : null;
    if (hit) out.set(s.n, { at: Math.round(hit.at * 10) / 10, spread: Math.round(hit.spread * 10) / 10 });
  }
  return out;
}
