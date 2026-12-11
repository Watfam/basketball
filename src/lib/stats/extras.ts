import { chancePoints } from "./periods";
import { teamRates } from "./derive";
import type { GameAnalysis, Shot, StatLine } from "./game";

// ---------------------------------------------------------------------------
// Free throws by quarter and by shooter
// ---------------------------------------------------------------------------

export interface FtCell {
  label: string;
  m: number;
  a: number;
}

export interface FtSplit {
  total: { m: number; a: number };
  byQuarter: FtCell[];
  /** Q1 to Q3 pooled, the comparison for the fourth quarter. */
  early: { m: number; a: number };
  byPlayer: { id: string; jersey: string; name: string; m: number; a: number }[];
}

export function ftSplit(games: GameAnalysis[]): FtSplit {
  const q = [0, 1, 2, 3, 4].map((i) => ({ label: i < 4 ? `Q${i + 1}` : "OT", m: 0, a: 0 }));
  const who = new Map<string, FtSplit["byPlayer"][number]>();
  let m = 0;
  let a = 0;
  for (const g of games) {
    for (const e of g.log.events) {
      if (e.k !== "ft" || e.s !== 0) continue;
      const cell = q[Math.min(e.q, 5) - 1];
      cell.a++;
      a++;
      if (e.m) {
        cell.m++;
        m++;
      }
      if (!e.p) continue;
      let r = who.get(e.p);
      if (!r) {
        const p = g.log.players.find((x) => x.id === e.p);
        r = { id: e.p, jersey: p?.jersey ?? "", name: p?.name ?? e.p, m: 0, a: 0 };
        who.set(e.p, r);
      }
      r.a++;
      if (e.m) r.m++;
    }
  }
  const early = q.slice(0, 3).reduce((s, c) => ({ m: s.m + c.m, a: s.a + c.a }), { m: 0, a: 0 });
  return {
    total: { m, a },
    byQuarter: q.filter((c) => c.a > 0),
    early,
    byPlayer: [...who.values()].sort((x, y) => y.a - x.a),
  };
}

// ---------------------------------------------------------------------------
// Turnover ledger
// ---------------------------------------------------------------------------

export interface LedgerRow {
  key: string;
  opponent: string;
  date: string | null;
  location: GameAnalysis["location"];
  result: GameAnalysis["result"];
  margin: number;
  /** Points we scored off their turnovers, and they scored off ours. */
  ours: number;
  theirs: number;
  tovUs: number;
  tovOpp: number;
}

export interface Ledger {
  rows: LedgerRow[];
  ours: number;
  theirs: number;
  /** Share of our points that came off their turnovers. */
  share: number | null;
  steals: number;
  /** Record in games where they scored more off our turnovers than we did off theirs. */
  behind: { w: number; l: number; t: number; n: number };
}

export function turnoverLedger(games: GameAnalysis[]): Ledger {
  const rows = games.map((g): LedgerRow => {
    const c = chancePoints(g);
    return { key: g.key, opponent: g.opponent, date: g.date, location: g.location, result: g.result, margin: g.us - g.opp, ours: c.us.offTov, theirs: c.opp.offTov, tovUs: g.team.tov, tovOpp: g.oppTeam.tov };
  });
  const ours = rows.reduce((a, r) => a + r.ours, 0);
  const theirs = rows.reduce((a, r) => a + r.theirs, 0);
  const pts = games.reduce((a, g) => a + g.us, 0);
  const behind = { w: 0, l: 0, t: 0, n: 0 };
  rows.forEach((r) => {
    if (r.theirs <= r.ours) return;
    behind.n++;
    if (r.result === "W") behind.w++;
    else if (r.result === "L") behind.l++;
    else behind.t++;
  });
  return { rows: rows.reverse(), ours, theirs, share: pts > 0 ? ours / pts : null, steals: games.reduce((a, g) => a + g.team.stl, 0), behind };
}

// ---------------------------------------------------------------------------
// Who should shoot: shots taken against points per shot
// ---------------------------------------------------------------------------

export interface UsageDot {
  id: string;
  jersey: string;
  name: string;
  shots: number;
  pps: number;
  pts: number;
  sec: number;
}

export const shotsOf = (l: StatLine) => l.fga + 0.44 * l.fta;

export interface UsageMap {
  dots: UsageDot[];
  /** Team points per shot. */
  avg: number;
  /** Shots below which a dot is drawn hollow. */
  small: number;
}

export const USAGE_MIN_SHOTS = 3;
export const USAGE_SMALL = 20;

export function usageMap(players: { id: string; jersey: string; name: string; line: StatLine }[], team: StatLine): UsageMap | null {
  const t = shotsOf(team);
  if (t <= 0) return null;
  const dots = players
    .map((p) => ({ id: p.id, jersey: p.jersey, name: p.name, shots: shotsOf(p.line), pps: shotsOf(p.line) > 0 ? p.line.pts / shotsOf(p.line) : 0, pts: p.line.pts, sec: p.line.sec }))
    .filter((d) => d.shots >= USAGE_MIN_SHOTS)
    .sort((a, b) => b.shots - a.shots);
  if (dots.length < 3) return null;
  return { dots, avg: team.pts / t, small: USAGE_SMALL };
}

export interface UsageNote {
  tag: string;
  text: string;
}

/** Plain-English reads of the map, each tied to a rule the reader can check. */
export function usageNotes(m: UsageMap): UsageNote[] {
  const out: UsageNote[] = [];
  const f = (v: number) => v.toFixed(2);
  const tag = (d: UsageDot) => `#${d.jersey} ${d.name}`;
  const big = m.dots.filter((d) => d.shots >= 30);
  const engine = [...big].sort((a, b) => b.pps - a.pps).filter((d) => d.pps > m.avg + 0.05)[0];
  if (engine) out.push({ tag: "Best return on volume", text: `${tag(engine)} returns ${f(engine.pps)} points a shot on ${Math.round(engine.shots)} shots, against the team's ${f(m.avg)}.` });
  const more = m.dots.filter((d) => d.shots < 30 && d.shots >= 8 && d.pps > m.avg + 0.1).sort((a, b) => b.pps - a.pps).slice(0, 3);
  if (more.length)
    out.push({
      tag: "Could shoot more",
      text: `${more.map((d) => `${tag(d)} (${f(d.pps)} on ${Math.round(d.shots)})`).join(", ")} ${more.length === 1 ? "returns" : "return"} more than the team does. ${more.some((d) => d.shots < m.small) ? "Dashed dots are small samples, so read them as a prompt, not a verdict." : ""}`.trim(),
    });
  const cost = big
    .filter((d) => d.pps < m.avg - 0.05)
    .map((d) => ({ d, lost: (m.avg - d.pps) * d.shots }))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, 2);
  if (cost.length)
    out.push({
      tag: "Below the team rate",
      text: `${cost.map(({ d, lost }) => `${tag(d)} takes ${Math.round(d.shots)} shots at ${f(d.pps)}, about ${Math.round(lost)} ${Math.round(lost) === 1 ? "point" : "points"} under the team rate`).join("; ")}. Shot difficulty is not in this number.`,
    });
  return out;
}

// ---------------------------------------------------------------------------
// Shot luck
// ---------------------------------------------------------------------------

export type LuckZone = "rim" | "paint" | "mid" | "three";

export const LUCK_ZONES: { id: LuckZone; label: string; pts: 2 | 3; base: number }[] = [
  { id: "rim", label: "At the rim", pts: 2, base: 55 },
  { id: "paint", label: "Paint", pts: 2, base: 40 },
  { id: "mid", label: "Mid-range", pts: 2, base: 33 },
  { id: "three", label: "Threes", pts: 3, base: 28 },
];

export const luckZoneOf = (s: Pick<Shot, "zone" | "three">): LuckZone => (s.three ? "three" : s.zone === "rim" ? "rim" : s.zone === "paint" ? "paint" : "mid");

export interface LuckCount {
  m: number;
  a: number;
}

export interface LuckCounts {
  us: Record<LuckZone, LuckCount>;
  opp: Record<LuckZone, LuckCount>;
}

export function luckCounts(shots: Shot[]): LuckCounts {
  const blank = (): Record<LuckZone, LuckCount> => ({ rim: { m: 0, a: 0 }, paint: { m: 0, a: 0 }, mid: { m: 0, a: 0 }, three: { m: 0, a: 0 } });
  const out: LuckCounts = { us: blank(), opp: blank() };
  for (const s of shots) {
    const c = out[s.side === 0 ? "us" : "opp"][luckZoneOf(s)];
    c.a++;
    if (s.made) c.m++;
  }
  return out;
}

/** Points above (positive) or below the baseline a side's makes in this zone came to. */
export const luckDelta = (c: LuckCount, base: number, pts: number) => (c.m - (c.a * base) / 100) * pts;

// ---------------------------------------------------------------------------
// Played twice
// ---------------------------------------------------------------------------

export interface Meeting {
  key: string;
  date: string | null;
  location: GameAnalysis["location"];
  result: GameAnalysis["result"];
  us: number;
  opp: number;
  overtime: boolean;
  poss: number;
  ortg: number | null;
  drtg: number | null;
  efg: number | null;
  oppEfg: number | null;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  tov: number;
  oppTov: number;
  pot: number;
  oppPot: number;
  orb: number;
  oppOrb: number;
}

export interface Rematch {
  opponent: string;
  meetings: Meeting[];
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function rematches(games: GameAnalysis[]): Rematch[] {
  const by = new Map<string, GameAnalysis[]>();
  for (const g of games) {
    const k = nameKey(g.opponent);
    by.set(k, [...(by.get(k) ?? []), g]);
  }
  return [...by.values()]
    .filter((list) => list.length > 1)
    .map((list) => {
      const sorted = [...list].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      return {
        opponent: sorted[sorted.length - 1].opponent,
        meetings: sorted.map((g): Meeting => {
          const r = teamRates(g.team, g.oppTeam);
          const c = chancePoints(g);
          return {
            key: g.key,
            date: g.date,
            location: g.location,
            result: g.result,
            us: g.us,
            opp: g.opp,
            overtime: g.overtime,
            poss: r.us.poss,
            ortg: r.us.ortg,
            drtg: r.opp.ortg,
            efg: r.us.efg,
            oppEfg: r.opp.efg,
            tpm: g.team.tpm,
            tpa: g.team.tpa,
            ftm: g.team.ftm,
            fta: g.team.fta,
            tov: g.team.tov,
            oppTov: g.oppTeam.tov,
            pot: c.us.offTov,
            oppPot: c.opp.offTov,
            orb: g.team.oreb,
            oppOrb: g.oppTeam.oreb,
          };
        }),
      };
    })
    .sort((a, b) => (b.meetings[b.meetings.length - 1].date ?? "").localeCompare(a.meetings[a.meetings.length - 1].date ?? ""));
}
