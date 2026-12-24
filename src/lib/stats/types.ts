// Normalised, JSON-serialisable game log. This is what gets stored in
// hoops.game_stat_logs.log and what every analysis function consumes.

export type EventKind =
  | "fg2"
  | "fg3"
  | "ft"
  | "ast"
  | "oreb"
  | "dreb"
  | "stl"
  | "tov"
  | "blk";

export interface LogPlayer {
  /** EasyStats player id (stable across games). */
  id: string;
  jersey: string;
  /** "L. Sparks" */
  name: string;
}

export interface LogEvent {
  /** Sequence number within the game (entry order). */
  n: number;
  k: EventKind;
  /** 1 = opponent. */
  s: 0 | 1;
  /** Our player id; null for opponent events (EasyStats tracks them as a team). */
  p: string | null;
  /** Period: 1-4 quarters, 5+ overtime. */
  q: number;
  /** Seconds left on the clock (made non-increasing); null when the game was tracked without a clock. */
  c: number | null;
  /** Made / missed, for shots and free throws. */
  m?: boolean;
  /** Shot location in feet, half-court frame: x 0-50 across, y 0-47 up from the baseline. */
  x?: number;
  y?: number;
  /** Index into stints: who was on the floor for us. */
  l: number;
  /** Seconds from the first play to when this one was keyed in (real time, so timeouts and whistles count). Absent on logs imported before it was kept. */
  w?: number;
}

export interface Stint {
  q: number;
  /** Clock when this five went in; null without a clock. */
  start: number | null;
  /** Clock when it came out. */
  end: number | null;
  players: string[];
}

export interface GameLog {
  version: 1;
  source: "easystats";
  /** EasyStats game id, used to stop the same game being imported twice. */
  esId: string | null;
  team: string;
  opponent: string;
  /** YYYY-MM-DD */
  date: string | null;
  players: LogPlayer[];
  stints: Stint[];
  events: LogEvent[];
  /** Highest period seen. */
  periods: number;
  /** Seconds in each period (index 0 = Q1). Overtime length is what was actually played. */
  periodLen: number[];
  hasClock: boolean;
}

/** One row of an EasyStats box-score CSV, used to check our numbers and to fill minutes when there's no clock. */
export interface BoxRow {
  jersey: string;
  name: string;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  oreb: number;
  dreb: number;
  foul: number;
  stl: number;
  tov: number;
  blk: number;
  ast: number;
  pm: number | null;
  min: number | null;
  pts: number;
}

export interface BoxScore {
  players: BoxRow[];
  us: BoxRow;
  opp: BoxRow;
  oppName: string;
  teamName: string;
}

export interface StoredGame {
  /** Row id in hoops.game_stat_logs. */
  id: string;
  /** Linked hoops.games row, if one matched. */
  gameId: string | null;
  location: "home" | "away" | "neutral" | null;
  log: GameLog;
  box: BoxScore | null;
}
