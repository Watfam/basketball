/**
 * Beat lanes: the same step and lag every line already carries, laid out as one row per player so a
 * coach can see (and drag) who moves when. Nothing new is stored — a bar is a line, and its place on the
 * row is its step plus its lag. Time runs in the same units as `timeWindow`: a step is 1.5 long and the
 * next one starts 1 later.
 */
import { distance, type Point } from "./geometry";
import { isBallLine } from "./marks";
import { resolveDefense } from "./resolve";
import { effectiveStep, isTimed, setLineLag, setLineStep, stepsOf, type Lag } from "./sequence";
import type { DefenseId, DrawnLine, Frame, OffenseId } from "./types";

export type LaneKey = OffenseId | DefenseId | "ball" | "other";

export type LaneBar = { line: DrawnLine; step: number; lag: number; start: number; end: number; track: number };
/** `tracks` is how many bars deep the row gets when two of one player's moves overlap in time. */
export type Lane = { key: LaneKey; bars: LaneBar[]; tracks: number };

/** How far a line's end can sit from a player and still be that player's move. */
const OWNER_REACH = 3;
/** How long one bar runs, in the same units as a step. */
export const BAR_LENGTH = 1.5;

export const ORDER: LaneKey[] = ["ball", "O1", "O2", "O3", "O4", "O5", "X1", "X2", "X3", "X4", "X5", "other"];

type Spots = Map<LaneKey, Point>;

function spotsOf(frame: Frame | undefined): Spots {
  const out: Spots = new Map();
  if (!frame) return out;
  for (const o of frame.offense) out.set(o.id, o.pos);
  for (const x of resolveDefense(frame)) out.set(x.id, x.pos);
  return out;
}

/**
 * Whose move a line is: the ball for a pass or handoff, otherwise the player it lines up with. A line
 * is drawn either leaving a spot (start on him in this step) or arriving at one (end on him here, start
 * where he stood the step before), so both are checked and the closest fit wins.
 */
export function laneOf(frame: Frame, line: DrawnLine, prev?: Frame, next?: Frame): LaneKey {
  if (isBallLine(line.type)) return "ball";
  const start = line.points[0];
  const end = line.points[line.points.length - 1];
  const here = spotsOf(frame);
  const before = spotsOf(prev);
  const after = spotsOf(next);
  let best: { key: LaneKey; d: number } | null = null;
  const consider = (key: LaneKey, from: Point | undefined, to: Point) => {
    if (!from) return;
    const d = distance(from, to);
    if (d <= OWNER_REACH && (!best || d < best.d)) best = { key, d };
  };
  for (const key of here.keys()) {
    consider(key, here.get(key), start);
    consider(key, before.get(key), start);
    consider(key, here.get(key), end);
    consider(key, after.get(key), end);
  }
  return best ? (best as { key: LaneKey }).key : "other";
}

/** One row per player who moves in this step, in a fixed order, each with its bars placed in time. */
export function laneRows(frame: Frame, prev?: Frame, next?: Frame): Lane[] {
  const rows = new Map<LaneKey, LaneBar[]>();
  for (const line of frame.lines) {
    if (!isTimed(line)) continue;
    const step = effectiveStep(frame.lines, line);
    const lag = line.lag ?? 0;
    const start = step - 1 + lag;
    const key = laneOf(frame, line, prev, next);
    rows.set(key, [...(rows.get(key) ?? []), { line, step, lag, start, end: start + BAR_LENGTH, track: 0 }]);
  }
  return ORDER.filter((k) => rows.has(k)).map((key) => {
    const bars = rows.get(key)!.sort((a, b) => a.start - b.start);
    const trackEnds: number[] = [];
    for (const bar of bars) {
      let t = trackEnds.findIndex((end) => end <= bar.start);
      if (t < 0) t = trackEnds.length;
      trackEnds[t] = bar.end;
      bar.track = t;
    }
    return { key, bars, tracks: Math.max(1, trackEnds.length) };
  });
}

/** How wide the whole row of time is, in step units. Never less than two steps, so a single move still has room to drag. */
export function laneSpan(frame: Frame): number {
  const ends = frame.lines.filter(isTimed).map((l) => effectiveStep(frame.lines, l) - 1 + (l.lag ?? 0) + BAR_LENGTH);
  return Math.max(2.5, ...ends, stepsOf(frame.lines).length + 0.5 + 1);
}

/**
 * Where a bar dropped at `units` lands: the nearest quarter, as a step and a lag. A lag of three
 * quarters isn't a thing, so it counts as the start of the next step. Never further out than one new step.
 */
export function slotFromUnits(units: number, lines: DrawnLine[]): { step: number | "new"; lag: 0 | Lag } {
  const top = Math.max(1, ...stepsOf(lines));
  const q = Math.max(0, Math.round(units * 4) / 4);
  let step = Math.floor(q) + 1;
  let frac = q - Math.floor(q);
  if (frac === 0.75) {
    step += 1;
    frac = 0;
  }
  const lag = (frac === 0.25 || frac === 0.5 ? frac : 0) as 0 | Lag;
  if (step > top) return { step: "new", lag };
  return { step, lag };
}

/** Moves one line to a step and lag in a single edit, leaving every other line's timing as it was. */
export function setLineSlot(lines: DrawnLine[], id: string, step: number | "new", lag: 0 | Lag): DrawnLine[] {
  return setLineLag(setLineStep(lines, id, step), id, lag);
}
