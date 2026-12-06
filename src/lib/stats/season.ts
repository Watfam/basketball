import { addLine, emptyLine, type GameAnalysis, type StatLine } from "./game";
import type { LogPlayer } from "./types";

export interface PlayerSeason {
  id: string;
  jersey: string;
  name: string;
  line: StatLine;
  /** Per-game lines, oldest first. */
  games: { key: string; line: StatLine }[];
}

export interface SeasonAnalysis {
  games: GameAnalysis[];
  record: { w: number; l: number; t: number };
  pf: number;
  pa: number;
  team: StatLine;
  oppTeam: StatLine;
  players: PlayerSeason[];
  /** Average points by quarter (Q1-Q4). */
  quarterAvg: { us: number[]; opp: number[] };
  /** Record in games decided by 5 or fewer, and in overtime. */
  close: { w: number; l: number };
  /** On/off: team points per 24 minutes with the player on vs. off the floor (timed games only). */
  onOff: Record<string, { on: number | null; off: number | null; netOn: number | null; netOff: number | null }>;
}

export function sortGames(games: GameAnalysis[]): GameAnalysis[] {
  return [...games].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.key.localeCompare(b.key));
}

export function analyzeSeason(input: GameAnalysis[]): SeasonAnalysis {
  const games = sortGames(input);
  const record = { w: 0, l: 0, t: 0 };
  let pf = 0;
  let pa = 0;
  let team = emptyLine();
  let oppTeam = emptyLine();
  const quarterSum = { us: [0, 0, 0, 0], opp: [0, 0, 0, 0] };
  const players = new Map<string, PlayerSeason>();
  const close = { w: 0, l: 0 };

  for (const g of games) {
    if (g.result === "W") record.w++;
    else if (g.result === "L") record.l++;
    else record.t++;
    pf += g.us;
    pa += g.opp;
    team = addLine(team, g.team);
    oppTeam = addLine(oppTeam, g.oppTeam);
    for (let q = 0; q < 4; q++) {
      quarterSum.us[q] += g.quarters.us[q] ?? 0;
      quarterSum.opp[q] += g.quarters.opp[q] ?? 0;
    }
    if (Math.abs(g.us - g.opp) <= 5 || g.overtime) {
      if (g.result === "W") close.w++;
      else if (g.result === "L") close.l++;
    }
    const meta = new Map<string, LogPlayer>(g.log.players.map((p) => [p.id, p]));
    for (const [id, line] of Object.entries(g.lines)) {
      const m = meta.get(id);
      let p = players.get(id);
      if (!p) {
        p = { id, jersey: m?.jersey ?? "", name: m?.name ?? id, line: emptyLine(), games: [] };
        players.set(id, p);
      } else if (m) {
        p.jersey = m.jersey;
        p.name = m.name;
      }
      p.line = addLine(p.line, line);
      p.games.push({ key: g.key, line });
    }
  }

  const n = Math.max(1, games.length);

  // On/off over the games where we know who was on the floor and for how long.
  const onOff: SeasonAnalysis["onOff"] = {};
  const timedGames = games.filter((g) => g.log.hasClock);
  const teamSec = timedGames.reduce((a, g) => a + (g.windowSec ?? g.log.periodLen.reduce((x, y) => x + y, 0)), 0);
  const teamPf = timedGames.reduce((a, g) => a + g.us, 0);
  const teamPa = timedGames.reduce((a, g) => a + g.opp, 0);
  for (const p of players.values()) {
    let sec = 0;
    let f = 0;
    let a = 0;
    for (const g of timedGames) {
      const l = g.lines[p.id];
      if (!l) continue;
      sec += l.sec;
      f += l.pf;
      a += l.pa;
    }
    if (sec <= 0) {
      onOff[p.id] = { on: null, off: null, netOn: null, netOff: null };
      continue;
    }
    const offSec = teamSec - sec;
    const per24 = (pts: number, s: number) => (s > 0 ? (pts / s) * 1440 : null);
    const netOn = per24(f - a, sec);
    const netOff = offSec > 60 ? per24(teamPf - f - (teamPa - a), offSec) : null;
    onOff[p.id] = { on: per24(f, sec), off: offSec > 60 ? per24(teamPf - f, offSec) : null, netOn, netOff };
  }

  return {
    games,
    record,
    pf,
    pa,
    team,
    oppTeam,
    players: [...players.values()].sort((a, b) => b.line.pts - a.line.pts),
    quarterAvg: { us: quarterSum.us.map((v) => v / n), opp: quarterSum.opp.map((v) => v / n) },
    close,
    onOff,
  };
}

export interface SeasonLineup {
  key: string;
  players: string[];
  sec: number;
  pf: number;
  pa: number;
  games: number;
}

/** Every five-man group across the season, with the time they shared the floor and the score while they did. */
export function seasonLineups(games: GameAnalysis[]): SeasonLineup[] {
  const map = new Map<string, SeasonLineup>();
  for (const g of games) {
    for (const l of g.lineups) {
      const cur = map.get(l.key) ?? { key: l.key, players: l.players, sec: 0, pf: 0, pa: 0, games: 0 };
      cur.sec += l.sec;
      cur.pf += l.pf;
      cur.pa += l.pa;
      cur.games++;
      map.set(l.key, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.sec - a.sec || b.pf - b.pa - (a.pf - a.pa));
}
