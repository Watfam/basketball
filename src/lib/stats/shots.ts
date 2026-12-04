import type { Shot } from "./game";
import { ZONES, type ZoneId } from "./zones";

export type MarginBucket = "any" | "ahead" | "behind" | "tied" | "close" | "clutch";

export interface ShotFilter {
  /** "us" = our shots, "opp" = shots we allowed. */
  side: "us" | "opp";
  games: string[] | null;
  /** Our shooters; for "opp" shots, players who were on the floor. */
  players: string[] | null;
  /** Only shots taken with all of these on the floor. */
  onFloorAll: string[] | null;
  periods: number[] | null;
  result: "all" | "made" | "missed";
  type: "all" | "2" | "3";
  zones: ZoneId[] | null;
  assisted: "all" | "assisted" | "unassisted";
  margin: MarginBucket;
  opponents: string[] | null;
}

export const DEFAULT_FILTER: ShotFilter = {
  side: "us",
  games: null,
  players: null,
  onFloorAll: null,
  periods: null,
  result: "all",
  type: "all",
  zones: null,
  assisted: "all",
  margin: "any",
  opponents: null,
};

export function filterShots(shots: Shot[], f: ShotFilter, opponentOf: (game: string) => string): Shot[] {
  const side = f.side === "us" ? 0 : 1;
  return shots.filter((s) => {
    if (s.side !== side) return false;
    if (f.games && !f.games.includes(s.game)) return false;
    if (f.opponents && !f.opponents.includes(opponentOf(s.game))) return false;
    if (f.players) {
      const hit = side === 0 ? !!s.p && f.players.includes(s.p) : f.players.some((id) => s.lineup.includes(id));
      if (!hit) return false;
    }
    if (f.onFloorAll && !f.onFloorAll.every((id) => s.lineup.includes(id))) return false;
    if (f.periods && !f.periods.includes(Math.min(s.q, 5))) return false;
    if (f.result === "made" && !s.made) return false;
    if (f.result === "missed" && s.made) return false;
    if (f.type === "2" && s.three) return false;
    if (f.type === "3" && !s.three) return false;
    if (f.zones && !f.zones.includes(s.zone)) return false;
    if (f.assisted === "assisted" && !s.ast) return false;
    if (f.assisted === "unassisted" && s.ast) return false;
    // Margin is from our side; flip it when looking at opponent shots so "ahead" means the shooter's team.
    const m = side === 0 ? s.margin : -s.margin;
    if (f.margin === "ahead" && m <= 0) return false;
    if (f.margin === "behind" && m >= 0) return false;
    if (f.margin === "tied" && m !== 0) return false;
    if (f.margin === "close" && Math.abs(m) > 5) return false;
    if (f.margin === "clutch" && !(s.q >= 4 && Math.abs(m) <= 5 && (s.c === null || s.c <= 180))) return false;
    return true;
  });
}

export interface ShotSummary {
  att: number;
  made: number;
  three: { att: number; made: number };
  /** Points per attempt. */
  pps: number | null;
  efg: number | null;
  avgDist: number | null;
  assistedPct: number | null;
}

export function summarize(shots: Shot[]): ShotSummary {
  let made = 0;
  let threeAtt = 0;
  let threeMade = 0;
  let pts = 0;
  let dist = 0;
  let madeAst = 0;
  for (const s of shots) {
    dist += s.dist;
    if (s.three) {
      threeAtt++;
      if (s.made) threeMade++;
    }
    if (s.made) {
      made++;
      pts += s.three ? 3 : 2;
      madeAst += s.ast ? 1 : 0;
    }
  }
  const att = shots.length;
  return {
    att,
    made,
    three: { att: threeAtt, made: threeMade },
    pps: att ? pts / att : null,
    efg: att ? (made + 0.5 * threeMade) / att : null,
    avgDist: att ? dist / att : null,
    assistedPct: made ? madeAst / made : null,
  };
}

export interface ZoneStat {
  id: ZoneId;
  att: number;
  made: number;
  pct: number | null;
  /** Share of all attempts that came from this zone. */
  freq: number;
}

export function zoneStats(shots: Shot[]): ZoneStat[] {
  const total = shots.length;
  return ZONES.map((z) => {
    const inZ = shots.filter((s) => s.zone === z.id);
    const made = inZ.filter((s) => s.made).length;
    return { id: z.id, att: inZ.length, made, pct: inZ.length ? made / inZ.length : null, freq: total ? inZ.length / total : 0 };
  });
}
