import type { GameAnalysis } from "./game";
import type { LogEvent } from "./types";

/** The closing stretch is the last five minutes of the fourth quarter. */
export const CLOSING_SEC = 300;
/** A game counts as still close when we led or trailed by this much or less at the start of the stretch. */
export const CLOSE_WITHIN = 10;

const pointsOf = (e: LogEvent) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

export interface ClosingPlayer {
  id: string;
  jersey: string;
  name: string;
  tov: number;
  /** Each free throw in the order it was shot. */
  ft: boolean[];
}

export interface ClosingTrace {
  /** Seconds left in the quarter. */
  c: number;
  /** Our lead after the play. */
  margin: number;
  side: 0 | 1;
}

export interface ClosingSide {
  pts: number;
  fgm: number;
  ftm: number;
  fta: number;
  tov: number;
}

export interface Closing {
  gameKey: string;
  opponent: string;
  date: string | null;
  location: GameAnalysis["location"];
  /** Our lead as the stretch began and as regulation ended. */
  leadStart: number;
  leadEnd: number;
  overtime: boolean;
  us: ClosingSide;
  opp: ClosingSide;
  close: boolean;
  /** Seconds left at which each turnover happened. */
  tovAt: { c: number; side: 0 | 1 }[];
  trace: ClosingTrace[];
  players: ClosingPlayer[];
}

const emptySide = (): ClosingSide => ({ pts: 0, fgm: 0, ftm: 0, fta: 0, tov: 0 });

/** The last five minutes of regulation. Null for games with no clock or fewer than four periods. */
export function closingOf(g: GameAnalysis): Closing | null {
  const { events, players } = g.log;
  if (!g.log.hasClock || g.log.periods < 4) return null;
  const inWindow = (e: LogEvent) => e.q === 4 && e.c !== null && e.c <= CLOSING_SEC;

  let us = 0;
  let opp = 0;
  let leadStart: number | null = null;
  const out: Closing = {
    gameKey: g.key,
    opponent: g.opponent,
    date: g.date,
    location: g.location,
    leadStart: 0,
    leadEnd: 0,
    overtime: g.overtime,
    us: emptySide(),
    opp: emptySide(),
    close: false,
    tovAt: [],
    trace: [],
    players: [],
  };
  const who = new Map<string, ClosingPlayer>();
  const rowOf = (id: string) => {
    let r = who.get(id);
    if (!r) {
      const p = players.find((x) => x.id === id);
      r = { id, jersey: p?.jersey ?? "", name: p?.name ?? id, tov: 0, ft: [] };
      who.set(id, r);
    }
    return r;
  };

  for (const e of events) {
    if (e.q > 4) break;
    const inside = inWindow(e);
    if (leadStart === null && inside) leadStart = us - opp;
    const side = e.s === 0 ? out.us : out.opp;
    const pts = pointsOf(e);
    if (pts) {
      if (e.s === 0) us += pts;
      else opp += pts;
    }
    if (!inside) continue;
    if (pts) {
      side.pts += pts;
      if (e.k !== "ft") side.fgm++;
      out.trace.push({ c: e.c as number, margin: us - opp, side: e.s });
    }
    if (e.k === "ft") {
      side.fta++;
      if (e.m) side.ftm++;
      if (e.s === 0 && e.p) rowOf(e.p).ft.push(!!e.m);
    }
    if (e.k === "tov") {
      side.tov++;
      out.tovAt.push({ c: e.c as number, side: e.s });
      if (e.s === 0 && e.p) rowOf(e.p).tov++;
    }
  }

  out.leadEnd = us - opp;
  out.leadStart = leadStart ?? out.leadEnd;
  out.close = Math.abs(out.leadStart) <= CLOSE_WITHIN;
  out.players = [...who.values()].filter((p) => p.tov > 0 || p.ft.length > 0).sort((a, b) => b.tov + b.ft.length - (a.tov + a.ft.length));
  return out;
}

export interface ClosingSeason {
  /** Every timed game, newest first. */
  all: Closing[];
  /** Only the ones still within CLOSE_WITHIN when the stretch began. */
  close: Closing[];
  total: { us: ClosingSide; opp: ClosingSide };
}

export function closingSeason(games: GameAnalysis[]): ClosingSeason {
  const all = games.map(closingOf).filter((c): c is Closing => c !== null).reverse();
  const close = all.filter((c) => c.close);
  const sum = (pick: (c: Closing) => ClosingSide): ClosingSide =>
    close.reduce((a, c) => {
      const s = pick(c);
      return { pts: a.pts + s.pts, fgm: a.fgm + s.fgm, ftm: a.ftm + s.ftm, fta: a.fta + s.fta, tov: a.tov + s.tov };
    }, emptySide());
  return { all, close, total: { us: sum((c) => c.us), opp: sum((c) => c.opp) } };
}
