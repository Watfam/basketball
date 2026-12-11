import type { FlowPoint, Run, StatLine } from "@/lib/stats/game";
import type { GameLog } from "@/lib/stats/types";
import type { Drought } from "@/lib/stats/droughts";
import type { Closing } from "@/lib/stats/closing";
import { buildTimeline, findLineup, posAt, spanByEvents, spanBySeconds, windowStats, type Mix, type Span, type Timeline, type WindowStats } from "@/lib/stats/timeline";
import type { PeriodId } from "@/lib/stats/periods";
import { clamp } from "../season/format";

/** Everything the game page needs from the server, all serializable. */
export interface GameData {
  log: GameLog;
  flow: FlowPoint[];
  runs: Run[];
  shots: import("@/lib/stats/game").Shot[];
  droughts: Drought[];
  usName: string;
  oppName: string;
  /** Team numbers and where to link each player. */
  players: { id: string; jersey: string; name: string; href: string }[];
  /** Box-score minutes when the game has no clock; null otherwise. */
  lineSec: Record<string, number> | null;
  eyebrow: string;
  trust: { ok: boolean; text: string } | null;
  note: string | null;
  /** The last five minutes of regulation; null when the game has no clock or is too short. */
  closing: Closing | null;
  facts: { biggestLead: { us: number; opp: number }; leadChanges: number; ties: number; timeAhead: { us: number; opp: number } | null; kills: { us: number; opp: number }; killShot: number };
}

export const mmss = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
export const signedN = (n: number) => (n > 0 ? `+${n}` : String(n));

export type Side = StatLine & Mix;
export const sideOf = (ws: WindowStats, s: 0 | 1): Side => ({ ...ws.mix[s], ...(s === 0 ? ws.us : ws.opp) });

export interface PerInfo {
  id: PeriodId;
  label: string;
  short: string;
  spans: Span[];
  ws: WindowStats;
}

/** What is shown: null in the page state means a moment (everything up to the cursor). */
export interface Sel {
  kind: "period" | "run" | "lineup" | "drought" | "range";
  id?: PeriodId;
  spans: Span[];
  label: string;
  side: 0 | 1 | null;
  /** Index into the game's runs. */
  run: number | null;
}

const firstEvent = (log: GameLog, q: number) => {
  const i = log.events.findIndex((e) => e.q >= q);
  return i < 0 ? log.events.length : i;
};

/** Exact quarter and half bounds taken from the events' own period, so the line score always adds up. */
export function buildPeriods(tl: Timeline): PerInfo[] {
  const { log, base } = tl;
  const n = log.periods;
  const endOf = (q: number) => (base[q - 1] ?? 0) + (log.periodLen[q - 1] ?? 0);
  const range = (qa: number, qb: number): Span => {
    const sp = spanByEvents(tl, firstEvent(log, qa), firstEvent(log, qb + 1));
    return { ...sp, s0: base[qa - 1] ?? 0, s1: endOf(qb) };
  };
  const mk = (id: PeriodId, label: string, short: string, sp: Span): PerInfo => ({ id, label, short, spans: [sp], ws: windowStats(tl, [sp]) });
  const out: PerInfo[] = [];
  for (let q = 1; q <= Math.min(4, n); q++) out.push(mk(`q${q}` as PeriodId, `Q${q}`, `Q${q}`, range(q, q)));
  if (n >= 1) out.push(mk("h1", "1st half", "1st half", range(1, Math.min(2, n))));
  if (n >= 3) out.push(mk("h2", "2nd half", "2nd half", range(3, Math.min(4, n))));
  if (n > 4) out.push(mk("ot", "Overtime", "OT", range(5, n)));
  out.push(mk("all", "Full game", "Game", range(1, n)));
  return out;
}

export function periodSel(p: PerInfo): Sel {
  return { kind: "period", id: p.id, spans: p.spans, label: p.label, side: null, run: null };
}

/** The sec on the timeline each scoring play happened (flow[0] is tip-off). */
export const flowSecs = (tl: Timeline, flow: FlowPoint[]) => flow.map((f) => (f.i < 0 ? 0 : (tl.secs[f.i] ?? 0)));

/** Last flow point at or before this second. */
export function flowIdx(secs: number[], s: number): number {
  let lo = 0;
  let hi = secs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (secs[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function runSpan(tl: Timeline, flow: FlowPoint[], r: Run): Span {
  const p0 = flow[Math.max(0, r.from - 1)].i + 1;
  const p1 = flow[r.to].i + 1;
  return spanByEvents(tl, p0, p1);
}

export function droughtSpan(tl: Timeline, d: Drought): Span {
  const len = tl.log.periodLen[d.q - 1] ?? 360;
  const a = (tl.base[d.q - 1] ?? 0) + (len - d.fromClock);
  const b = (tl.base[d.q - 1] ?? 0) + (len - d.toClock);
  const sp = spanBySeconds(tl, a, b);
  return d.toClock > 0 ? { ...sp, p1: posAt(tl, b - 1e-6) } : sp;
}

export interface RotationRow {
  id: string;
  sec: number;
  net: number;
  bars: { s0: number; s1: number; net: number }[];
}

const ptsOf = (e: { m?: boolean; k: string }) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

/** Who was on the floor and when, with the score while each stint lasted. Empty without a clock. */
export function buildRotation(tl: Timeline): RotationRow[] {
  const net = new Map<number, number>();
  for (const e of tl.log.events) {
    const p = ptsOf(e);
    if (p) net.set(e.l, (net.get(e.l) ?? 0) + (e.s === 0 ? p : -p));
  }
  const rows = new Map<string, RotationRow>();
  for (const st of tl.stints) {
    const n = net.get(st.idx) ?? 0;
    for (const id of st.players) {
      const r = rows.get(id) ?? { id, sec: 0, net: 0, bars: [] };
      r.sec += st.s1 - st.s0;
      r.net += n;
      r.bars.push({ s0: st.s0, s1: st.s1, net: n });
      rows.set(id, r);
    }
  }
  return [...rows.values()].sort((a, b) => b.sec - a.sec);
}

export interface Five {
  key: string;
  players: string[];
  sec: number;
  net: number;
}

export function buildFives(tl: Timeline, limit = 8): Five[] {
  const m = new Map<string, Five>();
  for (const st of tl.stints) {
    const players = [...st.players].sort();
    const key = players.join("|");
    const f = m.get(key) ?? { key, players, sec: 0, net: 0 };
    f.sec += st.s1 - st.s0;
    m.set(key, f);
  }
  const top = [...m.values()].sort((a, b) => b.sec - a.sec).slice(0, limit);
  for (const f of top) {
    const ws = windowStats(tl, findLineup(tl, f.players));
    f.net = ws.us.pts - ws.opp.pts;
  }
  return top;
}

export const windowEnd = (spans: Span[]) => Math.max(...spans.map((s) => s.s1));

/** Three plain-English lines about how the game was decided. */
export function storyLines(per: Record<string, PerInfo>, usName: string, oppName: string, droughts: Drought[]): [string, string][] {
  const out: [string, string][] = [];
  const qs = (["q1", "q2", "q3", "q4"] as const).filter((id) => per[id]);
  if (qs.length === 0) return out;
  const m = (id: string) => per[id].ws.us.pts - per[id].ws.opp.pts;
  const best = qs.reduce((a, b) => (Math.abs(m(b)) > Math.abs(m(a)) ? b : a));
  const bm = m(best);
  const bw = per[best].ws;
  const side = sideOf(bw, bm >= 0 ? 0 : 1);
  const sN = bm >= 0 ? usName : oppName;
  const oN = bm >= 0 ? oppName : usName;
  let t = `${sN} ${bm === 0 ? "split" : "won"} ${per[best].label} ${bw.us.pts}-${bw.opp.pts}`;
  if (side.pts && side.offTov / side.pts >= 0.4) t += `, ${side.offTov} of ${side.pts} points off ${oN} turnovers`;
  else if (side.pts && side.second / side.pts >= 0.3) t += `, ${side.second} of ${side.pts} on second chances`;
  out.push(["Decided", `${t}.`]);

  if (per.h1 && per.h2) {
    const h1 = per.h1.ws;
    const h2 = per.h2.ws;
    const d1 = h1.us.pts - h1.opp.pts;
    const d2 = h2.us.pts - h2.opp.pts;
    const tail =
      Math.sign(d2) !== Math.sign(d1) || d2 === 0
        ? d2 === 0
          ? ", even"
          : `, ${d2 > 0 ? usName : oppName} took it`
        : `, a ${Math.abs(d2) >= Math.abs(d1) ? "bigger" : "smaller"} margin than the first`;
    out.push(["At the half", `${d1 > 0 ? "Led" : d1 < 0 ? "Trailed" : "Tied"} ${h1.us.pts}-${h1.opp.pts}. The second half was ${h2.us.pts}-${h2.opp.pts}${tail}.`]);
  }

  const worst = qs.reduce((a, b) => (per[b].ws.us.pts < per[a].ws.us.pts ? b : a));
  const ww = per[worst].ws.us;
  let w = `${usName} scored ${ww.pts} in ${per[worst].label}, ${ww.fgm} of ${ww.fga} from the field with ${ww.tov} turnovers.`;
  if (droughts.length) {
    const list = droughts.map((d) => mmss(d.sec)).join(" and ");
    w += ` ${droughts.length === 1 ? "One scoreless stretch" : `${droughts.length} scoreless stretches`} of ${droughts.length === 1 ? "" : "about "}${list}.`;
  }
  out.push(["Soft spot", w]);
  return out;
}

export const jerseyTag = (players: { id: string; jersey: string }[], ids: string[]) => ids.map((id) => `#${players.find((p) => p.id === id)?.jersey ?? "?"}`).join(" ");

export { clamp };

export interface GameModel {
  data: GameData;
  tl: Timeline;
  total: number;
  clocked: boolean;
  perList: PerInfo[];
  per: Record<string, PerInfo>;
  flowSec: number[];
  rotation: RotationRow[];
  fives: Five[];
  runSpans: Span[];
  droughtSpans: Span[];
  story: [string, string][];
}

export function buildModel(data: GameData): GameModel {
  const tl = buildTimeline(data.log);
  const perList = buildPeriods(tl);
  const per = Object.fromEntries(perList.map((p) => [p.id, p])) as Record<string, PerInfo>;
  return {
    data,
    tl,
    total: tl.total,
    clocked: data.log.hasClock,
    perList,
    per,
    flowSec: flowSecs(tl, data.flow),
    rotation: buildRotation(tl),
    fives: buildFives(tl, 8),
    runSpans: data.runs.map((r) => runSpan(tl, data.flow, r)),
    droughtSpans: data.droughts.map((d) => droughtSpan(tl, d)),
    story: storyLines(per, data.usName, data.oppName, data.droughts),
  };
}

/** The score after the last scoring play at or before this second. */
export function scoreAt(m: GameModel, sec: number): { us: number; opp: number; wp: number; k: number } {
  const k = flowIdx(m.flowSec, sec);
  const f = m.data.flow[k];
  return { us: f.us, opp: f.opp, wp: f.wp, k };
}

/** First three letters, upper case, for the scoreboard chips. */
export const abbr = (s: string) => s.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
