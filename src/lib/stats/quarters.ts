import { bump, emptyLine, type GameAnalysis, type StatLine } from "./game";

const REG = 4;
const poss = (l: StatLine) => l.fga - l.oreb + l.tov + 0.44 * l.fta;
const efg = (l: StatLine) => (l.fga > 0 ? (l.fgm + 0.5 * l.tpm) / l.fga : 0);

/** Our and their totals for each regulation quarter, summed over games, plus how many games had that quarter. */
export function quarterLines(games: GameAnalysis[]): { us: StatLine[]; opp: StatLine[]; n: number[] } {
  const us = Array.from({ length: REG }, emptyLine);
  const opp = Array.from({ length: REG }, emptyLine);
  const n = Array(REG).fill(0) as number[];
  for (const g of games) {
    for (let q = 0; q < REG; q++) if (g.log.periods > q) n[q]++;
    for (const e of g.log.events) {
      if (e.q > REG) continue;
      bump(e.s === 0 ? us[e.q - 1] : opp[e.q - 1], e.k, e);
    }
  }
  return { us, opp, n };
}

export interface Cause {
  key: string;
  label: string;
  /** Plain-language line with the real counts behind the number. */
  detail: string;
  /** Points per game this costs (negative) or gains (positive) in the quarter, compared with our other three quarters. */
  pts: number;
}

export interface QuarterDiagnosis {
  q: number;
  games: number;
  /** Net points per game in this quarter, and per quarter in the other three. */
  net: number;
  otherNet: number;
  /** net - otherNet, which is exactly the sum of the causes. */
  gap: number;
  causes: Cause[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const per = (v: number, n: number) => (n > 0 ? v / n : 0);

/**
 * Splits the gap between one quarter and the other three into shooting, turnovers, offensive rebounds, free throws
 * and pace. pts = 2 x eFG x shots + free throws, and shots = possessions + OREB - TOV - 0.44 x FTA, so the pieces add up
 * to the real difference in net points.
 */
export function quarterDiagnosis(games: GameAnalysis[], q: number): QuarterDiagnosis | null {
  const { us, opp, n } = quarterLines(games);
  const qi = q - 1;
  const others = [0, 1, 2, 3].filter((i) => i !== qi);
  const nQ = n[qi];
  const nO = others.reduce((a, i) => a + n[i], 0);
  if (nQ === 0 || nO === 0) return null;

  const sum = (arr: StatLine[], idx: number[]) => {
    const t = emptyLine();
    for (const i of idx) for (const k of Object.keys(t) as (keyof StatLine)[]) t[k] += arr[i][k];
    return t;
  };
  const side = (arr: StatLine[]) => ({ q: sum(arr, [qi]), o: sum(arr, others) });
  const U = side(us);
  const T = side(opp);

  const net = per(U.q.pts - T.q.pts, nQ);
  const otherNet = per(U.o.pts - T.o.pts, nO);

  // Returns the five pieces of one team's points change per game (this quarter minus the other quarters).
  const pieces = (A: { q: StatLine; o: StatLine }) => {
    const aq = { fga: per(A.q.fga, nQ), tov: per(A.q.tov, nQ), oreb: per(A.q.oreb, nQ), fta: per(A.q.fta, nQ), ftm: per(A.q.ftm, nQ), poss: per(poss(A.q), nQ) };
    const ao = { tov: per(A.o.tov, nO), oreb: per(A.o.oreb, nO), fta: per(A.o.fta, nO), ftm: per(A.o.ftm, nO), poss: per(poss(A.o), nO) };
    const k = 2 * efg(A.o);
    return {
      shooting: aq.fga * 2 * (efg(A.q) - efg(A.o)),
      turnovers: -k * (aq.tov - ao.tov),
      oreb: k * (aq.oreb - ao.oreb),
      ft: aq.ftm - ao.ftm - k * 0.44 * (aq.fta - ao.fta),
      pace: k * (aq.poss - ao.poss),
    };
  };
  const a = pieces(U);
  const b = pieces(T);

  const f = (v: number) => v.toFixed(1);
  const pg = (l: StatLine, key: keyof StatLine, cnt: number) => per(l[key], cnt);
  const causes: Cause[] = [
    {
      key: "our-shooting",
      label: "Our shooting",
      detail: `${pct1(efg(U.q))} effective FG in this quarter vs ${pct1(efg(U.o))} in the others (${U.q.fgm}-${U.q.fga} total).`,
      pts: a.shooting,
    },
    {
      key: "our-tov",
      label: "Our turnovers",
      detail: `${f(pg(U.q, "tov", nQ))} a game vs ${f(pg(U.o, "tov", nO))} per quarter elsewhere.`,
      pts: a.turnovers,
    },
    {
      key: "our-oreb",
      label: "Our offensive rebounds",
      detail: `${f(pg(U.q, "oreb", nQ))} a game vs ${f(pg(U.o, "oreb", nO))} per quarter elsewhere.`,
      pts: a.oreb,
    },
    {
      key: "our-ft",
      label: "Our free throws",
      detail: `${f(pg(U.q, "fta", nQ))} attempts, ${f(pg(U.q, "ftm", nQ))} made a game vs ${f(pg(U.o, "fta", nO))} and ${f(pg(U.o, "ftm", nO))} elsewhere.`,
      pts: a.ft,
    },
    {
      key: "their-shooting",
      label: "Their shooting",
      detail: `${pct1(efg(T.q))} effective FG for them vs ${pct1(efg(T.o))} in the others (${T.q.fgm}-${T.q.fga} total).`,
      pts: -b.shooting,
    },
    {
      key: "their-tov",
      label: "Turnovers we force",
      detail: `${f(pg(T.q, "tov", nQ))} a game vs ${f(pg(T.o, "tov", nO))} per quarter elsewhere.`,
      pts: -b.turnovers,
    },
    {
      key: "their-oreb",
      label: "Offensive rebounds we give up",
      detail: `${f(pg(T.q, "oreb", nQ))} a game vs ${f(pg(T.o, "oreb", nO))} per quarter elsewhere.`,
      pts: -b.oreb,
    },
    {
      key: "their-ft",
      label: "Their free throws",
      detail: `${f(pg(T.q, "fta", nQ))} attempts, ${f(pg(T.q, "ftm", nQ))} made a game vs ${f(pg(T.o, "fta", nO))} and ${f(pg(T.o, "ftm", nO))} elsewhere.`,
      pts: -b.ft,
    },
    {
      key: "pace",
      label: "Pace",
      detail: `${f(per(poss(U.q), nQ))} possessions for us a game vs ${f(per(poss(U.o), nO))} per quarter elsewhere.`,
      pts: a.pace - b.pace,
    },
  ];
  causes.sort((x, y) => x.pts - y.pts);
  return { q, games: nQ, net: r1(net), otherNet: r1(otherNet), gap: net - otherNet, causes };
}

const pct1 = (v: number) => `${(v * 100).toFixed(0)}%`;

export interface SegmentCell {
  /** Net points (us minus them) over timed games. */
  net: number;
  pf: number;
  pa: number;
}

/** Net points in each third of each quarter (2 minutes), over games tracked with a clock. */
export function quarterSegments(games: GameAnalysis[], parts = 3): { cells: SegmentCell[][]; games: number } {
  const cells = Array.from({ length: REG }, () => Array.from({ length: parts }, () => ({ net: 0, pf: 0, pa: 0 })));
  let used = 0;
  for (const g of games) {
    if (!g.log.hasClock) continue;
    used++;
    for (const e of g.log.events) {
      if (e.q > REG || e.c === null) continue;
      const pts = e.k === "ft" ? (e.m ? 1 : 0) : e.k === "fg2" ? (e.m ? 2 : 0) : e.k === "fg3" ? (e.m ? 3 : 0) : 0;
      if (!pts) continue;
      const len = g.log.periodLen[e.q - 1] ?? 360;
      const seg = Math.min(parts - 1, Math.max(0, Math.floor(((len - e.c) / len) * parts)));
      const cell = cells[e.q - 1][seg];
      if (e.s === 0) cell.pf += pts;
      else cell.pa += pts;
      cell.net = cell.pf - cell.pa;
    }
  }
  return { cells, games: used };
}

export interface SegmentLineup {
  key: string;
  players: string[];
  sec: number;
  pf: number;
  pa: number;
  /** Our plays (shots and turnovers) while they were in this stretch. */
  plays: number;
  games: number;
}

export interface SegmentPlayer {
  id: string;
  sec: number;
  pf: number;
  pa: number;
}

export interface SegmentGame {
  key: string;
  opponent: string;
  date: string | null;
  pf: number;
  pa: number;
}

export interface SegmentDetail {
  q: number;
  seg: number;
  games: number;
  /** Everything we and they did in this stretch, summed over games with a clock. */
  us: StatLine;
  opp: StatLine;
  /** Groups that played it, most time first. */
  lineups: SegmentLineup[];
  /** Individuals, most time first. pf/pa are team points while he was on the floor. */
  players: SegmentPlayer[];
  perGame: SegmentGame[];
}

/** Who was out there and what happened in every two-minute stretch of every quarter, over games tracked with a clock. */
export function segmentDetails(games: GameAnalysis[], parts = 3): SegmentDetail[][] {
  const out: SegmentDetail[][] = Array.from({ length: REG }, (_, qi) =>
    Array.from({ length: parts }, (_, seg) => ({ q: qi + 1, seg, games: 0, us: emptyLine(), opp: emptyLine(), lineups: [], players: [], perGame: [] })),
  );
  const lu = Array.from({ length: REG }, () => Array.from({ length: parts }, () => new Map<string, SegmentLineup & { gs: Set<string> }>()));
  const pl = Array.from({ length: REG }, () => Array.from({ length: parts }, () => new Map<string, SegmentPlayer>()));
  const lineupOf = (qi: number, seg: number, players: string[]) => {
    const sorted = [...players].sort();
    const key = sorted.join("+");
    let a = lu[qi][seg].get(key);
    if (!a) {
      a = { key, players: sorted, sec: 0, pf: 0, pa: 0, plays: 0, games: 0, gs: new Set() };
      lu[qi][seg].set(key, a);
    }
    return a;
  };
  const playerOf = (qi: number, seg: number, id: string) => {
    let a = pl[qi][seg].get(id);
    if (!a) {
      a = { id, sec: 0, pf: 0, pa: 0 };
      pl[qi][seg].set(id, a);
    }
    return a;
  };

  for (const g of games) {
    if (!g.log.hasClock) continue;
    const per = Array.from({ length: REG }, () => Array.from({ length: parts }, () => ({ pf: 0, pa: 0 })));
    for (let qi = 0; qi < REG; qi++) for (let seg = 0; seg < parts; seg++) out[qi][seg].games++;

    for (const st of g.log.stints) {
      if (st.q > REG || st.start === null || st.end === null) continue;
      const qi = st.q - 1;
      const len = g.log.periodLen[qi] ?? 360;
      for (let seg = 0; seg < parts; seg++) {
        const hi = len - (seg * len) / parts;
        const lo = len - ((seg + 1) * len) / parts;
        const sec = Math.max(0, Math.min(st.start, hi) - Math.max(st.end, lo));
        if (sec <= 0) continue;
        lineupOf(qi, seg, st.players).sec += sec;
        for (const id of st.players) playerOf(qi, seg, id).sec += sec;
      }
    }

    for (const e of g.log.events) {
      if (e.q > REG || e.c === null) continue;
      const qi = e.q - 1;
      const len = g.log.periodLen[qi] ?? 360;
      const seg = Math.min(parts - 1, Math.max(0, Math.floor(((len - e.c) / len) * parts)));
      const d = out[qi][seg];
      bump(e.s === 0 ? d.us : d.opp, e.k, e);
      const st = g.log.stints[e.l];
      if (!st) continue;
      const pts = e.k === "ft" ? (e.m ? 1 : 0) : e.k === "fg2" ? (e.m ? 2 : 0) : e.k === "fg3" ? (e.m ? 3 : 0) : 0;
      const L = lineupOf(qi, seg, st.players);
      L.gs.add(g.key);
      if (e.s === 0 && (e.k === "fg2" || e.k === "fg3" || e.k === "tov")) L.plays++;
      if (pts) {
        if (e.s === 0) L.pf += pts;
        else L.pa += pts;
        for (const id of st.players) {
          if (e.s === 0) playerOf(qi, seg, id).pf += pts;
          else playerOf(qi, seg, id).pa += pts;
        }
        if (e.s === 0) per[qi][seg].pf += pts;
        else per[qi][seg].pa += pts;
      }
    }

    for (let qi = 0; qi < REG; qi++)
      for (let seg = 0; seg < parts; seg++) out[qi][seg].perGame.push({ key: g.key, opponent: g.opponent, date: g.date, ...per[qi][seg] });
  }

  for (let qi = 0; qi < REG; qi++)
    for (let seg = 0; seg < parts; seg++) {
      const d = out[qi][seg];
      d.lineups = [...lu[qi][seg].values()]
        .map(({ gs, ...l }) => ({ ...l, games: gs.size }))
        .filter((l) => l.sec > 0.5 || l.plays > 0 || l.pf > 0 || l.pa > 0)
        .sort((a, b) => b.sec - a.sec || b.plays - a.plays);
      d.players = [...pl[qi][seg].values()].filter((p) => p.sec > 0.5 || p.pf > 0 || p.pa > 0).sort((a, b) => b.sec - a.sec);
    }
  return out;
}

export interface LineupRating {
  key: string;
  players: string[];
  games: number;
  sec: number;
  pf: number;
  pa: number;
  /** Our / their possessions while this group was on the floor. */
  possUs: number;
  possOpp: number;
  ortg: number | null;
  drtg: number | null;
  net: number | null;
  /** Possessions (ours) in each of Q1-Q4. */
  byQuarter: number[];
  /** Points for/against per quarter. */
  netByQuarter: number[];
  /** Effective FG% for and against, turnovers and offensive rebounds while on. */
  us: StatLine;
  opp: StatLine;
}

function rate(pts: number, p: number) {
  return p > 0 ? (pts / p) * 100 : null;
}

interface Acc {
  players: string[];
  games: Set<string>;
  us: StatLine;
  opp: StatLine;
  sec: number;
  byQuarter: number[];
  netByQuarter: number[];
}

function toRating(key: string, a: Acc): LineupRating {
  const pu = poss(a.us);
  const po = poss(a.opp);
  const ortg = rate(a.us.pts, pu);
  const drtg = rate(a.opp.pts, po);
  return {
    key,
    players: a.players,
    games: a.games.size,
    sec: a.sec,
    pf: a.us.pts,
    pa: a.opp.pts,
    possUs: pu,
    possOpp: po,
    ortg,
    drtg,
    net: ortg !== null && drtg !== null ? ortg - drtg : null,
    byQuarter: a.byQuarter,
    netByQuarter: a.netByQuarter,
    us: a.us,
    opp: a.opp,
  };
}

function collect(games: GameAnalysis[], size: 5 | 2) {
  const map = new Map<string, Acc>();
  const get = (key: string, players: string[]) => {
    let a = map.get(key);
    if (!a) {
      a = { players, games: new Set(), us: emptyLine(), opp: emptyLine(), sec: 0, byQuarter: Array(REG).fill(0), netByQuarter: Array(REG).fill(0) };
      map.set(key, a);
    }
    return a;
  };
  const groupsOf = (players: string[]): string[][] => {
    const p = [...players].sort();
    if (size === 5) return [p];
    const out: string[][] = [];
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) out.push([p[i], p[j]]);
    return out;
  };
  for (const g of games) {
    g.log.stints.forEach((st) => {
      if (st.start === null || st.end === null) return;
      const dur = Math.max(0, st.start - st.end);
      for (const grp of groupsOf(st.players)) {
        const a = get(grp.join("+"), grp);
        a.sec += dur;
      }
    });
    for (const e of g.log.events) {
      const st = g.log.stints[e.l];
      if (!st) continue;
      for (const grp of groupsOf(st.players)) {
        const a = get(grp.join("+"), grp);
        a.games.add(g.key);
        bump(e.s === 0 ? a.us : a.opp, e.k, e);
        const pts = e.k === "ft" ? (e.m ? 1 : 0) : e.k === "fg2" ? (e.m ? 2 : 0) : e.k === "fg3" ? (e.m ? 3 : 0) : 0;
        if (e.q <= REG && pts) a.netByQuarter[e.q - 1] += e.s === 0 ? pts : -pts;
        if (e.q <= REG && e.s === 0 && (e.k === "fg2" || e.k === "fg3" || e.k === "tov")) a.byQuarter[e.q - 1]++;
      }
    }
  }
  return map;
}

/** Every five-man group, rated per 100 possessions over the possessions they actually played. */
export function lineupRatings(games: GameAnalysis[]): LineupRating[] {
  return [...collect(games, 5).entries()].map(([k, a]) => toRating(k, a));
}

/** The same ratings for every pair of players who shared the floor. */
export function pairRatings(games: GameAnalysis[]): LineupRating[] {
  return [...collect(games, 2).entries()].map(([k, a]) => toRating(k, a));
}

export interface RotationTier {
  /** Starters on the floor: "4-5", "2-3" or "0-1". */
  tier: string;
  /** Share of this quarter's plays (shots, turnovers, free throws) that came with this many starters out there. */
  share: number;
  /** Net points per 100 possessions in these stretches. */
  net: number | null;
  poss: number;
}

/** How much of each quarter is played by the starting five versus bench groups, and how we do in each. Starters are each game's opening five. */
export function rotationByQuarter(games: GameAnalysis[]): { tiers: RotationTier[][]; avgStarters: number[] } {
  const tiers = ["4-5", "2-3", "0-1"];
  const bucket = (n: number) => (n >= 4 ? 0 : n >= 2 ? 1 : 2);
  const acc = Array.from({ length: REG }, () => tiers.map(() => ({ us: emptyLine(), opp: emptyLine(), plays: 0 })));
  const tot = Array(REG).fill(0) as number[];
  const sumStarters = Array(REG).fill(0) as number[];
  for (const g of games) {
    const first = g.log.stints.find((s) => s.q === 1) ?? g.log.stints[0];
    if (!first) continue;
    const starters = new Set(first.players);
    for (const e of g.log.events) {
      if (e.q > REG) continue;
      const st = g.log.stints[e.l];
      if (!st) continue;
      const k = st.players.filter((p) => starters.has(p)).length;
      const cell = acc[e.q - 1][bucket(k)];
      bump(e.s === 0 ? cell.us : cell.opp, e.k, e);
      cell.plays++;
      tot[e.q - 1]++;
      sumStarters[e.q - 1] += k;
    }
  }
  return {
    avgStarters: sumStarters.map((s, i) => (tot[i] ? s / tot[i] : 0)),
    tiers: acc.map((row, qi) =>
      row.map((c, ti) => {
        const pu = poss(c.us);
        const po = poss(c.opp);
        const ortg = rate(c.us.pts, pu);
        const drtg = rate(c.opp.pts, po);
        return { tier: tiers[ti], share: tot[qi] ? c.plays / tot[qi] : 0, net: ortg !== null && drtg !== null ? ortg - drtg : null, poss: pu };
      }),
    ),
  };
}
