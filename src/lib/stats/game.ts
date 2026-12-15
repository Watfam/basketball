import type { BoxScore, EventKind, GameLog, LogEvent } from "./types";
import { distFromHoop, zoneOf, type ZoneId } from "./zones";
import { winProbability } from "./winprob";

export interface StatLine {
  gp: number;
  /** Seconds on the floor, over the games where time was tracked. */
  sec: number;
  /** Games where minutes are known. */
  timedGp: number;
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
  tov: number;
  blk: number;
  /** Points scored / allowed while on the floor. */
  pf: number;
  pa: number;
  /** Our possessions while on the floor (the whole game for the team line). */
  tp: number;
  /** Missed shots while on the floor: ro = ours (his chances to grab an offensive rebound), rd = theirs (his chances for a defensive one). */
  ro: number;
  rd: number;
  /** Rebounds our team took while he was on the floor, his own included. */
  tb: number;
}

export const emptyLine = (): StatLine => ({
  gp: 0,
  sec: 0,
  timedGp: 0,
  pts: 0,
  fgm: 0,
  fga: 0,
  tpm: 0,
  tpa: 0,
  ftm: 0,
  fta: 0,
  oreb: 0,
  dreb: 0,
  ast: 0,
  stl: 0,
  tov: 0,
  blk: 0,
  pf: 0,
  pa: 0,
  tp: 0,
  ro: 0,
  rd: 0,
  tb: 0,
});

/**
 * Which end of the floor a missed shot gave a rebound chance at: "o" when we missed (our chance to
 * crash), "d" when they did. Every missed field goal counts, whether or not anyone recorded the board
 * (a loose ball out of bounds is still a chance nobody took). A missed free throw counts only when a
 * rebound follows it, since a miss on the first of two is dead and has no board.
 */
export function missEnd(events: LogEvent[], i: number): "o" | "d" | null {
  const e = events[i];
  if (e.m) return null;
  const next = events[i + 1];
  const live = e.k === "fg2" || e.k === "fg3" || (e.k === "ft" && !!next && (next.k === "oreb" || next.k === "dreb"));
  return live ? (e.s === 0 ? "o" : "d") : null;
}

/** How much one of our events adds to our possession count: shots and turnovers end one, a free throw trip is 0.44, an offensive rebound gives one back. */
export function possWeight(k: EventKind): number {
  return k === "fg2" || k === "fg3" || k === "tov" ? 1 : k === "ft" ? 0.44 : k === "oreb" ? -1 : 0;
}

export function addLine(a: StatLine, b: StatLine): StatLine {
  const out = emptyLine();
  for (const k of Object.keys(out) as (keyof StatLine)[]) out[k] = a[k] + b[k];
  return out;
}

export interface Shot {
  /** Which game (StoredGame.id). */
  game: string;
  n: number;
  q: number;
  c: number | null;
  /** 0-1 through the game. */
  t: number;
  side: 0 | 1;
  /** Shooter id (ours); null for the opponent. */
  p: string | null;
  three: boolean;
  made: boolean;
  x: number;
  y: number;
  dist: number;
  zone: ZoneId;
  /** Our player who got the assist. */
  ast: string | null;
  /** Who was on the floor for us. */
  lineup: string[];
  /** Our lead before the shot. */
  margin: number;
}

export interface FlowPoint {
  /** Index into log.events, -1 for tip-off. */
  i: number;
  q: number;
  c: number | null;
  /** 0-1 through the game. */
  t: number;
  sec: number;
  us: number;
  opp: number;
  /** Our chance to win after this play. */
  wp: number;
  /** wp change caused by this play. */
  dwp: number;
}

export interface Run {
  side: 0 | 1;
  pts: number;
  /** FlowPoint indices (inclusive). */
  from: number;
  to: number;
  q: number;
}

export interface LineupLine {
  key: string;
  players: string[];
  sec: number;
  pf: number;
  pa: number;
  stints: number;
}

export interface GameAnalysis {
  key: string;
  gameId: string | null;
  opponent: string;
  date: string | null;
  location: "home" | "away" | "neutral" | null;
  us: number;
  opp: number;
  result: "W" | "L" | "T";
  overtime: boolean;
  timed: boolean;
  log: GameLog;
  quarters: { us: number[]; opp: number[] };
  lines: Record<string, StatLine>;
  team: StatLine;
  oppTeam: StatLine;
  shots: Shot[];
  flow: FlowPoint[];
  lineups: LineupLine[];
  runs: Run[];
  biggestLead: { us: number; opp: number };
  leadChanges: number;
  ties: number;
  /** Seconds of the game each side spent ahead; null without a clock. */
  timeAhead: { us: number; opp: number } | null;
  wpMin: number;
  /** Set on a situation-filtered game: seconds of the game that were in the situation. */
  windowSec?: number;
}

const pointsOf = (e: LogEvent) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

export function bump(line: StatLine, k: EventKind, e: LogEvent) {
  switch (k) {
    case "fg2":
      line.fga++;
      if (e.m) {
        line.fgm++;
        line.pts += 2;
      }
      break;
    case "fg3":
      line.fga++;
      line.tpa++;
      if (e.m) {
        line.fgm++;
        line.tpm++;
        line.pts += 3;
      }
      break;
    case "ft":
      line.fta++;
      if (e.m) {
        line.ftm++;
        line.pts++;
      }
      break;
    case "ast":
      line.ast++;
      break;
    case "oreb":
      line.oreb++;
      break;
    case "dreb":
      line.dreb++;
      break;
    case "stl":
      line.stl++;
      break;
    case "tov":
      line.tov++;
      break;
    case "blk":
      line.blk++;
      break;
  }
}

export function analyzeGame(
  log: GameLog,
  meta: { key: string; gameId?: string | null; location?: "home" | "away" | "neutral" | null; box?: BoxScore | null },
): GameAnalysis {
  const { events, stints } = log;
  const lines: Record<string, StatLine> = {};
  const lineOf = (id: string) => (lines[id] ??= emptyLine());
  const team = emptyLine();
  const oppTeam = emptyLine();

  // Who was on the floor: stint minutes (when there's a clock).
  for (const st of stints) {
    const dur = st.start !== null && st.end !== null ? Math.max(0, st.start - st.end) : 0;
    for (const id of st.players) {
      const l = lineOf(id);
      l.sec += dur;
    }
  }
  // Without a clock, borrow the box score's minutes if we have them.
  if (!log.hasClock && meta.box) {
    for (const row of meta.box.players) {
      const p = log.players.find((x) => x.jersey === row.jersey);
      if (p && row.min !== null) lineOf(p.id).sec = row.min * 60;
    }
  }
  const timed = log.hasClock || !!meta.box?.players.some((r) => r.min !== null);

  // Event totals.
  for (const e of events) {
    if (e.s === 1) {
      bump(oppTeam, e.k, e);
      continue;
    }
    bump(team, e.k, e);
    if (e.p) bump(lineOf(e.p), e.k, e);
  }

  // Our possessions each player was on the floor for: shots, free throw trips and turnovers, less offensive rebounds.
  for (const e of events) {
    if (e.s !== 0) continue;
    const w = possWeight(e.k);
    if (!w) continue;
    team.tp += w;
    for (const id of stints[e.l]?.players ?? []) lineOf(id).tp += w;
  }

  // Every miss was a rebound chance for whoever was on the floor, whether or not anyone got the board.
  events.forEach((e, i) => {
    const end = missEnd(events, i);
    const ours = e.s === 0 && (e.k === "oreb" || e.k === "dreb");
    if (!end && !ours) return;
    const on = stints[e.l]?.players ?? [];
    if (end) {
      team[end === "o" ? "ro" : "rd"]++;
      for (const id of on) lineOf(id)[end === "o" ? "ro" : "rd"]++;
    }
    if (ours) {
      team.tb++;
      for (const id of on) lineOf(id).tb++;
    }
  });

  // Score, plus-minus and the flow of the game.
  const totalSec = log.periodLen.reduce((a, b) => a + b, 0);
  const regSec = Math.min(4, log.periods) * 360;
  const secOffset: number[] = [];
  let acc = 0;
  for (const len of log.periodLen) {
    secOffset.push(acc);
    acc += len;
  }
  const perPeriodCount: Record<number, number> = {};
  for (const e of events) perPeriodCount[e.q] = (perPeriodCount[e.q] ?? 0) + 1;
  const seenInPeriod: Record<number, number> = {};

  const quarters = { us: Array(log.periods).fill(0) as number[], opp: Array(log.periods).fill(0) as number[] };
  let us = 0;
  let opp = 0;
  const flow: FlowPoint[] = [{ i: -1, q: 1, c: log.hasClock ? 360 : null, t: 0, sec: 0, us: 0, opp: 0, wp: 0.5, dwp: 0 }];
  let prevWp = 0.5;
  const elapsedOf = (e: LogEvent): number => {
    const base = secOffset[e.q - 1] ?? 0;
    const len = log.periodLen[e.q - 1] ?? 360;
    if (log.hasClock && e.c !== null) return Math.min(totalSec, base + (len - e.c));
    seenInPeriod[e.q] = (seenInPeriod[e.q] ?? 0) + 1;
    return base + (len * seenInPeriod[e.q]) / (perPeriodCount[e.q] || 1);
  };

  const elapsed = events.map(elapsedOf);

  const stintPf: Record<number, [number, number]> = {};
  let leadChanges = 0;
  let ties = 0;
  let lastLeader = 0;
  let bigUs = 0;
  let bigOpp = 0;
  let timeAheadUs = 0;
  let timeAheadOpp = 0;
  let prevElapsed = 0;
  let wpMin = 1;

  events.forEach((e, i) => {
    const pts = pointsOf(e);
    // Time spent ahead, attributed up to this play.
    if (log.hasClock) {
      const dt = Math.max(0, elapsed[i] - prevElapsed);
      if (us > opp) timeAheadUs += dt;
      else if (opp > us) timeAheadOpp += dt;
      prevElapsed = elapsed[i];
    }
    if (pts > 0) {
      if (e.s === 0) {
        us += pts;
        quarters.us[e.q - 1] += pts;
      } else {
        opp += pts;
        quarters.opp[e.q - 1] += pts;
      }
      const on = stints[e.l]?.players ?? [];
      for (const id of on) {
        const l = lineOf(id);
        if (e.s === 0) l.pf += pts;
        else l.pa += pts;
      }
      const sp = (stintPf[e.l] ??= [0, 0]);
      if (e.s === 0) sp[0] += pts;
      else sp[1] += pts;
      if (e.s === 0) team.pf += pts;
      else team.pa += pts;

      const leader = us === opp ? 0 : us > opp ? 1 : -1;
      if (leader === 0) ties++;
      else if (lastLeader !== 0 && leader !== lastLeader) leadChanges++;
      if (leader !== 0) lastLeader = leader;
      bigUs = Math.max(bigUs, us - opp);
      bigOpp = Math.max(bigOpp, opp - us);

      const sec = elapsed[i];
      const ot = e.q > 4;
      const left = ot ? (log.periodLen[e.q - 1] ?? 180) - (sec - (secOffset[e.q - 1] ?? 0)) : Math.max(0, regSec - sec);
      const wp = winProbability(us - opp, left, 0, ot);
      wpMin = Math.min(wpMin, wp);
      flow.push({ i, q: e.q, c: e.c, t: totalSec ? sec / totalSec : 0, sec, us, opp, wp, dwp: wp - prevWp });
      prevWp = wp;
    }
  });

  // Final result pins the last probability.
  const result: "W" | "L" | "T" = us > opp ? "W" : us < opp ? "L" : "T";
  const last = flow[flow.length - 1];
  last.wp = result === "W" ? 1 : result === "L" ? 0 : 0.5;
  last.dwp = last.wp - (flow[flow.length - 2]?.wp ?? 0.5);

  // Plus/minus drives on-floor games played.
  for (const id of Object.keys(lines)) lines[id].gp = 1;
  team.gp = 1;
  oppTeam.gp = 1;
  if (timed) {
    for (const id of Object.keys(lines)) if (lines[id].sec > 0) lines[id].timedGp = 1;
    team.timedGp = 1;
    team.sec = log.hasClock ? totalSec * 5 : Object.values(lines).reduce((a, l) => a + l.sec, 0);
  }

  // Lineups: each distinct five, their minutes and net points.
  const lineupMap = new Map<string, number>();
  const lineups: LineupLine[] = [];
  stints.forEach((st, si) => {
    const key = [...st.players].sort().join("+");
    let idx = lineupMap.get(key);
    if (idx === undefined) {
      idx = lineups.length;
      lineupMap.set(key, idx);
      lineups.push({ key, players: [...st.players].sort(), sec: 0, pf: 0, pa: 0, stints: 0 });
    }
    const l = lineups[idx];
    l.stints++;
    if (st.start !== null && st.end !== null) l.sec += Math.max(0, st.start - st.end);
    l.pf += stintPf[si]?.[0] ?? 0;
    l.pa += stintPf[si]?.[1] ?? 0;
  });
  const usedLineups = lineups.filter((l) => l.pf + l.pa > 0 || l.sec > 0).sort((a, b) => b.pf - b.pa - (a.pf - a.pa) || b.sec - a.sec);

  // Shots with assist links and the score going in.
  const shots: Shot[] = [];
  const assisted = new Map<number, string>();
  // The assist is usually logged right after the basket but sometimes just before it, so look
  // both ways and take the nearest made shot by a teammate that hasn't been credited yet.
  events.forEach((e, i) => {
    if (e.k !== "ast" || e.s !== 0 || !e.p) return;
    let best = -1;
    let bestGap = Infinity;
    for (let j = Math.max(0, i - 5); j <= Math.min(events.length - 1, i + 3); j++) {
      const c = events[j];
      if (c.s !== 0 || !c.m || (c.k !== "fg2" && c.k !== "fg3") || c.p === e.p || c.q !== e.q || assisted.has(j)) continue;
      if (c.c !== null && e.c !== null && Math.abs(c.c - e.c) > 12) continue;
      // Looking back is slightly preferred over looking ahead.
      const gap = j < i ? i - j : j - i + 0.5;
      if (gap < bestGap) {
        bestGap = gap;
        best = j;
      }
    }
    if (best >= 0) assisted.set(best, e.p);
  });
  let su = 0;
  let so = 0;
  events.forEach((e, i) => {
    if ((e.k === "fg2" || e.k === "fg3") && e.x !== undefined && e.y !== undefined) {
      shots.push({
        game: meta.key,
        n: e.n,
        q: e.q,
        c: e.c,
        t: totalSec ? elapsed[i] / totalSec : 0,
        side: e.s,
        p: e.p,
        three: e.k === "fg3",
        made: !!e.m,
        x: e.x,
        y: e.y,
        dist: distFromHoop(e.x, e.y),
        zone: zoneOf(e.x, e.y, e.k === "fg3"),
        ast: assisted.get(i) ?? null,
        lineup: stints[e.l]?.players ?? [],
        margin: su - so,
      });
    }
    const pts = pointsOf(e);
    if (e.s === 0) su += pts;
    else so += pts;
  });

  // Scoring runs: unanswered points by one side (one run per stretch, three or more points).
  const runs: Run[] = [];
  {
    let side: 0 | 1 | null = null;
    let pts = 0;
    let from = 0;
    for (let k = 1; k < flow.length; k++) {
      const d0 = flow[k].us - flow[k - 1].us;
      const s: 0 | 1 = d0 > 0 ? 0 : 1;
      const d = d0 > 0 ? d0 : flow[k].opp - flow[k - 1].opp;
      if (side === s) {
        pts += d;
      } else {
        if (side !== null && pts >= 6) runs.push({ side, pts, from, to: k - 1, q: flow[k - 1].q });
        side = s;
        pts = d;
        from = k;
      }
    }
    if (side !== null && pts >= 6) runs.push({ side, pts, from, to: flow.length - 1, q: flow[flow.length - 1].q });
  }

  return {
    key: meta.key,
    gameId: meta.gameId ?? null,
    opponent: log.opponent,
    date: log.date,
    location: meta.location ?? null,
    us,
    opp,
    result,
    overtime: log.periods > 4,
    timed,
    log,
    quarters,
    lines,
    team,
    oppTeam,
    shots,
    flow,
    lineups: usedLineups,
    runs,
    biggestLead: { us: bigUs, opp: bigOpp },
    leadChanges,
    ties,
    timeAhead: log.hasClock ? { us: timeAheadUs, opp: timeAheadOpp } : null,
    wpMin,
  };
}
