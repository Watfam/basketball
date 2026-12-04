import { clock } from "./derive";
import type { FlowPoint } from "./game";
import type { GameLog, LogEvent } from "./types";
import { winProbability } from "./winprob";

export const periodLabel = (q: number) => (q <= 4 ? `Q${q}` : q === 5 ? "OT" : `${q - 4}OT`);

/** "#3 Sparks made a 3-pointer", in plain words. */
export function describeEvent(log: GameLog, e: LogEvent): string {
  const who = (id: string | null) => {
    const p = id ? log.players.find((x) => x.id === id) : null;
    return p ? `#${p.jersey} ${p.name}` : null;
  };
  const subject = e.s === 1 ? log.opponent : (who(e.p) ?? "Our team");
  switch (e.k) {
    case "fg2":
      return `${subject} ${e.m ? "made a 2-pointer" : "missed a 2-pointer"}`;
    case "fg3":
      return `${subject} ${e.m ? "made a 3-pointer" : "missed a 3-pointer"}`;
    case "ft":
      return `${subject} ${e.m ? "made a free throw" : "missed a free throw"}`;
    case "ast":
      return `${subject} assist`;
    case "oreb":
      return `${subject} offensive rebound`;
    case "dreb":
      return `${subject} defensive rebound`;
    case "stl":
      return `${subject} steal`;
    case "tov":
      return `${subject} turnover`;
    case "blk":
      return `${subject} block`;
  }
}

/** Where on the game's timeline a flow point sits, as text. */
export function timeLabel(log: GameLog, fp: FlowPoint): string {
  if (fp.i < 0) return "Tip-off";
  return log.hasClock && fp.c !== null ? `${periodLabel(fp.q)} ${clock(fp.c)}` : periodLabel(fp.q);
}

/** The period boundaries along the game's 0-1 timeline: where each quarter starts, plus the end. */
export function periodEdges(log: GameLog): number[] {
  const total = log.periodLen.reduce((a, b) => a + b, 0) || 1;
  const edges = [0];
  let acc = 0;
  for (const len of log.periodLen) {
    acc += len;
    edges.push(acc / total);
  }
  return edges;
}

export const totalSeconds = (log: GameLog) => log.periodLen.reduce((a, b) => a + b, 0);

/** Our chance to win with `lead` after `sec` elapsed seconds, using the same clock rules as the flow points. */
export function winProbAt(log: GameLog, lead: number, sec: number): number {
  const regSec = Math.min(4, log.periods) * 360;
  if (sec <= regSec) return winProbability(lead, Math.max(0, regSec - sec), 0, false);
  let acc = regSec;
  for (let q = 5; q <= log.periods; q++) {
    const len = log.periodLen[q - 1] ?? 180;
    if (sec <= acc + len) return winProbability(lead, acc + len - sec, 0, true);
    acc += len;
  }
  return winProbability(lead, 0, 0, true);
}

/** Index of the last flow point at or before time t (0-1). */
export function pointAt(flow: FlowPoint[], t: number): number {
  let lo = 0;
  let hi = flow.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (flow[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The period and (when the game was clocked) the time left at a point t (0-1) on the game's timeline. */
export function momentLabel(log: GameLog, t: number): string {
  const edges = periodEdges(log);
  if (t <= 0) return "Tip-off";
  let k = 0;
  while (k < log.periodLen.length - 1 && t > edges[k + 1]) k++;
  if (!log.hasClock) return periodLabel(k + 1);
  const total = totalSeconds(log);
  const left = Math.max(0, log.periodLen[k] - (t - edges[k]) * total);
  return `${periodLabel(k + 1)} ${clock(left)}`;
}
