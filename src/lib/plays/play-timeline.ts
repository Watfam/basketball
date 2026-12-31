/**
 * The whole-play timeline: every frame's beat lanes, laid end to end as one continuous rail instead of
 * one popup per step. Each transition (frame to the next) is a segment; segments sit side by side, each
 * sized to its own `laneSpan` so a busy transition gets more room without stretching its bars. A bar's
 * global position is just its segment's offset plus its own `start` — nothing about `laneRows`/`laneSpan`
 * themselves changes.
 */
import { laneRows, laneSpan, ORDER, type Lane, type LaneKey } from "./lanes";
import type { Frame } from "./types";

/** Pixels per unit of beat-time, shared by layout and drag math so a bar is always the same size. */
export const PX_PER_UNIT = 90;

export type Segment = { frameIndex: number; span: number; rows: Lane[] };

/** One segment per transition — there's nothing to sequence after the last frame. */
export function buildSegments(frames: Frame[]): Segment[] {
  return frames.slice(0, -1).map((f, i) => ({
    frameIndex: i,
    span: laneSpan(f),
    rows: laneRows(f, frames[i - 1], frames[i + 1]),
  }));
}

/** Where each segment starts, in beat-units, as a running total of the segments before it. */
export function segmentOffsets(segments: Segment[]): number[] {
  const offsets: number[] = [];
  let acc = 0;
  for (const s of segments) {
    offsets.push(acc);
    acc += s.span;
  }
  return offsets;
}

export function totalUnits(segments: Segment[]): number {
  return segments.reduce((sum, s) => sum + s.span, 0);
}

/** Every player who moves anywhere in the play, in the fixed display order. */
export function unionKeys(segments: Segment[]): LaneKey[] {
  const present = new Set<LaneKey>();
  for (const s of segments) for (const r of s.rows) present.add(r.key);
  return ORDER.filter((k) => present.has(k));
}

/**
 * A row's height has to match across every segment so bars line up at the seams between them — so it's
 * sized to whichever segment needed the most overlapping tracks for that player, not just this one.
 */
export function tracksForKey(segments: Segment[], key: LaneKey): number {
  return Math.max(1, ...segments.map((s) => s.rows.find((r) => r.key === key)?.tracks ?? 1));
}

/** Cumulative top offset (in px) for each key, given a fixed per-track row height. */
export function rowTops(keys: LaneKey[], segments: Segment[], rowH: number): Map<LaneKey, number> {
  const tops = new Map<LaneKey, number>();
  let y = 0;
  for (const k of keys) {
    tops.set(k, y);
    y += rowH * tracksForKey(segments, k);
  }
  return tops;
}

export function totalHeight(keys: LaneKey[], segments: Segment[], rowH: number): number {
  return keys.reduce((sum, k) => sum + rowH * tracksForKey(segments, k), 0);
}
