import type { GameAnalysis } from "./game";

/** A scoreless stretch this long (seconds of game clock) counts as stagnant. */
export const DROUGHT_SEC = 180;

export interface DroughtLineup {
  players: string[];
  sec: number;
}

export interface Drought {
  gameKey: string;
  opponent: string;
  date: string | null;
  q: number;
  /** Clock when we last scored (or the period began) and when we scored again (or the period ended). */
  fromClock: number;
  toClock: number;
  sec: number;
  fgm: number;
  fga: number;
  tov: number;
  /** Points the other team scored in the same stretch. */
  oppPts: number;
  /** Who was on the floor, most time first. */
  lineups: DroughtLineup[];
}

const ptsOf = (k: string, made: boolean | undefined) => (made ? (k === "fg3" ? 3 : k === "fg2" ? 2 : k === "ft" ? 1 : 0) : 0);

/** Stretches inside one period where we went `minSec` or longer without a point. Games tracked without a clock have none. */
export function droughtsOf(g: GameAnalysis, minSec = DROUGHT_SEC): Drought[] {
  const { log } = g;
  if (!log.hasClock) return [];
  const out: Drought[] = [];
  for (let q = 1; q <= log.periods; q++) {
    const len = log.periodLen[q - 1] ?? 360;
    const evs = log.events.filter((e) => e.q === q && e.c !== null);
    const elapsed = (c: number | null) => len - (c ?? len);
    const marks = [0, ...evs.filter((e) => e.s === 0 && ptsOf(e.k, e.m) > 0).map((e) => elapsed(e.c)), len];
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i - 1];
      const b = marks[i];
      if (b - a < minSec) continue;
      const inside = evs.filter((e) => elapsed(e.c) > a && elapsed(e.c) <= b && !(e.s === 0 && ptsOf(e.k, e.m) > 0));
      const lineups = new Map<string, DroughtLineup>();
      for (const st of log.stints) {
        if (st.q !== q || st.start === null || st.end === null) continue;
        const sec = Math.min(b, elapsed(st.end)) - Math.max(a, elapsed(st.start));
        if (sec <= 0) continue;
        const players = [...st.players].sort();
        const key = players.join("+");
        const cur = lineups.get(key);
        if (cur) cur.sec += sec;
        else lineups.set(key, { players, sec });
      }
      out.push({
        gameKey: g.key,
        opponent: g.opponent,
        date: g.date,
        q,
        fromClock: len - a,
        toClock: len - b,
        sec: b - a,
        fgm: inside.filter((e) => e.s === 0 && (e.k === "fg2" || e.k === "fg3") && e.m).length,
        fga: inside.filter((e) => e.s === 0 && (e.k === "fg2" || e.k === "fg3")).length,
        tov: inside.filter((e) => e.s === 0 && e.k === "tov").length,
        oppPts: inside.reduce((n, e) => n + (e.s === 1 ? ptsOf(e.k, e.m) : 0), 0),
        lineups: [...lineups.values()].sort((x, y) => y.sec - x.sec),
      });
    }
  }
  return out;
}
