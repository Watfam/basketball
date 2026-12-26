// Where a game stands on the way from "no video" to "every play lined up", for the film hub.

import { reach, type Anchor, type Moment } from "./clips";

export type FilmState = "none" | "linked" | "partial" | "synced";

export interface FilmStatus {
  state: FilmState;
  /** Share of the game's highlight plays that sit near a lined-up one, 0 to 100; 0 until two plays are lined up. */
  percent: number;
  /** Plays lined up by hand or by the scoreboard reader. */
  lined: number;
  total: number;
}

/** A game needs two lined-up plays before the rest can be placed at all; 80% reach counts as done. */
export function filmStatus(hasFilm: boolean, moments: Moment[], anchors: Anchor[]): FilmStatus {
  const lined = anchors.filter((a) => a.n !== null).length;
  if (!hasFilm) return { state: "none", percent: 0, lined: 0, total: moments.length };
  if (lined < 2 || moments.length === 0) return { state: "linked", percent: 0, lined, total: moments.length };
  const { near, total } = reach(moments, anchors);
  const percent = total ? Math.round((near / total) * 100) : 0;
  return { state: percent >= 80 ? "synced" : "partial", percent, lined, total: moments.length };
}
