/**
 * Timing inside one frame. Every line that moves somebody (or the ball) has a STEP: lines on the same
 * step play together, step 2 starts as step 1 finishes. A line can also start a quarter or half of the
 * way into its step (`lag`) so two moves overlap instead of running in lockstep.
 *
 * Nothing here is stored beyond `DrawnLine.beat` and `DrawnLine.lag`. A frame whose lines carry neither
 * keeps the original timing exactly, so plays saved before steps existed play the way they always did.
 */
import { BALL_LINE_TYPES } from "./marks";
import type { DrawnLine } from "./types";

export type NewLineMode = "auto" | "same" | "next";
export type Lag = NonNullable<DrawnLine["lag"]>;

/** A shot is the ball going up, not a movement: it has no timing of its own. */
export const isTimed = (line: DrawnLine) => line.type !== "shot";

const isBall = (line: DrawnLine) => BALL_LINE_TYPES.includes(line.type);

/** The step a line plays on. A pass or handoff nobody timed goes right after whatever is moving, as it always has. */
export function effectiveStep(lines: DrawnLine[], line: DrawnLine): number {
  if (line.beat !== undefined) return line.beat;
  if (!isBall(line)) return 1;
  const moving = lines.filter((l) => isTimed(l) && !isBall(l)).map((l) => l.beat ?? 1);
  return moving.length ? Math.max(...moving) + 1 : 1;
}

/** The distinct steps in use, in order. */
export function stepsOf(lines: DrawnLine[]): number[] {
  return [...new Set(lines.filter(isTimed).map((l) => effectiveStep(lines, l)))].sort((a, b) => a - b);
}

/** True once the coach has set any step or lag in this frame, which is when the frame stops using the original two-slot timing. */
export const hasExplicitTiming = (lines: DrawnLine[]) => lines.some((l) => l.beat !== undefined || l.lag !== undefined);

/** Writes each line's current effective step onto it, so changing one line's timing can't shift another's. */
export function withExplicitSteps(lines: DrawnLine[]): DrawnLine[] {
  return lines.map((l) => (isTimed(l) ? { ...l, beat: effectiveStep(lines, l) } : l));
}

/** Renumbers steps 1, 2, 3 with no gaps, keeping their order. */
function compact(lines: DrawnLine[]): DrawnLine[] {
  const used = [...new Set(lines.filter(isTimed).map((l) => l.beat ?? 1))].sort((a, b) => a - b);
  return lines.map((l) => (isTimed(l) ? { ...l, beat: used.indexOf(l.beat ?? 1) + 1 } : l));
}

function reassign(lines: DrawnLine[], key: (l: DrawnLine) => number | undefined): DrawnLine[] {
  const frozen = withExplicitSteps(lines);
  return compact(frozen.map((l) => (isTimed(l) ? { ...l, beat: key(l) ?? l.beat } : l)));
}

/** Puts one line on an existing step, or on a brand new one after the last. */
export function setLineStep(lines: DrawnLine[], id: string, step: number | "new"): DrawnLine[] {
  const last = Math.max(0, ...stepsOf(lines));
  const target = step === "new" ? last + 1 : step;
  return reassign(lines, (l) => (l.id === id ? target : undefined));
}

/** Every selected line starts together, on the earliest step any of them had. */
export function runTogether(lines: DrawnLine[], ids: string[]): DrawnLine[] {
  const picked = lines.filter((l) => ids.includes(l.id) && isTimed(l));
  if (picked.length < 2) return lines;
  const start = Math.min(...picked.map((l) => effectiveStep(lines, l)));
  return reassign(lines, (l) => (ids.includes(l.id) ? start : undefined));
}

/** The selected lines play one after another in the order they were tapped, starting where the earliest of them already sat. */
export function inTappedOrder(lines: DrawnLine[], ids: string[]): DrawnLine[] {
  const picked = ids.map((id) => lines.find((l) => l.id === id)).filter((l): l is DrawnLine => !!l && isTimed(l));
  if (picked.length < 2) return lines;
  const start = Math.min(...picked.map((l) => effectiveStep(lines, l)));
  const n = picked.length;
  return reassign(lines, (l) => {
    const i = picked.findIndex((p) => p.id === l.id);
    return i < 0 ? undefined : start + i / n;
  });
}

/** How far into its step a line starts. 0 clears it. */
export function setLineLag(lines: DrawnLine[], id: string, lag: 0 | Lag): DrawnLine[] {
  return withExplicitSteps(lines).map((l) => {
    if (l.id !== id) return l;
    const { lag: _old, ...rest } = l;
    void _old;
    return lag === 0 ? rest : { ...rest, lag };
  });
}

/** Adds a freshly drawn line, placing it by the coach's new-line setting. Auto leaves it untimed, which is what drawing has always done. */
export function addTimedLine(lines: DrawnLine[], line: DrawnLine, mode: NewLineMode): DrawnLine[] {
  if (mode === "auto" || !isTimed(line)) return [...lines, line];
  const frozen = withExplicitSteps(lines);
  const timed = frozen.filter(isTimed);
  const last = timed[timed.length - 1]?.beat;
  const top = Math.max(0, ...timed.map((l) => l.beat ?? 1));
  const step = mode === "same" ? (last ?? 1) : top + 1;
  return [...frozen, { ...line, beat: step }];
}

/** Removes one line and closes any step it leaves empty. */
export function removeTimedLine(lines: DrawnLine[], id: string): DrawnLine[] {
  const rest = lines.filter((l) => l.id !== id);
  return hasExplicitTiming(rest) ? compact(rest) : rest;
}

/**
 * The slice of the transition (0 to 1) each line gets, given every timed line's step and lag.
 *
 * A step lasts 1.5 units and the next one starts 1 unit later, so consecutive steps overlap by half a
 * step and read as one continuous action. A lag pushes a line's start back a quarter or half unit.
 * With no lag anywhere this is exactly the original even split, which is why old plays are unchanged.
 */
export function timeWindow(step: number, lag: number, all: { step: number; lag: number }[]): [number, number] {
  const sorted = [...new Set(all.map((a) => a.step))].sort((a, b) => a - b);
  const maxLag = Math.max(0, ...all.map((a) => a.lag));
  const k = sorted.length;
  if (k <= 1) {
    const total = 1 + maxLag;
    return [lag / total, (lag + 1) / total];
  }
  const index = sorted.indexOf(step);
  const total = Math.max(k + 0.5, ...all.map((a) => sorted.indexOf(a.step) + a.lag + 1.5));
  return [(index + lag) / total, Math.min(1, (index + lag + 1.5) / total)];
}
