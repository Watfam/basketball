import { bump, emptyLine, missEnd, possWeight, type StatLine } from "./game";
import { chanceTags, type ChanceKind } from "./periods";
import type { GameLog, LogEvent } from "./types";
import { clock } from "./derive";
import { periodLabel } from "./describe";

const pointsOf = (e: LogEvent) => (e.m ? (e.k === "fg3" ? 3 : e.k === "fg2" ? 2 : e.k === "ft" ? 1 : 0) : 0);

export interface TimelineStint {
  idx: number;
  /** Elapsed game seconds when this five went in / came out. */
  s0: number;
  s1: number;
  players: string[];
}

export interface Timeline {
  log: GameLog;
  total: number;
  /** Elapsed game seconds of every event (estimated from play order when there is no clock). */
  secs: number[];
  /** Score after the first p events. */
  cumUs: number[];
  cumOpp: number[];
  tags: (ChanceKind | null)[];
  /** Where each period starts, in elapsed seconds. */
  base: number[];
  /** Who was on the floor and when. Empty without a game clock. */
  stints: TimelineStint[];
}

/** A stretch of the game: events [p0, p1) and the elapsed seconds they cover. */
export interface Span {
  p0: number;
  p1: number;
  s0: number;
  s1: number;
}

export function buildTimeline(log: GameLog): Timeline {
  const { events } = log;
  const total = log.periodLen.reduce((a, b) => a + b, 0);
  const base: number[] = [];
  let acc = 0;
  for (const len of log.periodLen) {
    base.push(acc);
    acc += len;
  }
  const perPeriod: Record<number, number> = {};
  for (const e of events) perPeriod[e.q] = (perPeriod[e.q] ?? 0) + 1;
  const seen: Record<number, number> = {};
  const secs = events.map((e) => {
    const b = base[e.q - 1] ?? 0;
    const len = log.periodLen[e.q - 1] ?? 360;
    if (log.hasClock && e.c !== null) return Math.min(total, b + (len - e.c));
    seen[e.q] = (seen[e.q] ?? 0) + 1;
    return b + (len * seen[e.q]) / (perPeriod[e.q] || 1);
  });

  const cumUs = [0];
  const cumOpp = [0];
  for (const e of events) {
    const pts = pointsOf(e);
    cumUs.push(cumUs[cumUs.length - 1] + (e.s === 0 ? pts : 0));
    cumOpp.push(cumOpp[cumOpp.length - 1] + (e.s === 1 ? pts : 0));
  }

  const stints: TimelineStint[] = [];
  if (log.hasClock) {
    log.stints.forEach((st, idx) => {
      if (st.start === null || st.end === null) return;
      const b = base[st.q - 1] ?? 0;
      const len = log.periodLen[st.q - 1] ?? 360;
      stints.push({ idx, s0: b + (len - st.start), s1: b + (len - st.end), players: st.players });
    });
  }
  return { log, total, secs, cumUs, cumOpp, tags: chanceTags(events), base, stints };
}

/** How many events had happened by this many elapsed seconds. */
export function posAt(tl: Timeline, sec: number): number {
  let lo = 0;
  let hi = tl.secs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tl.secs[mid] <= sec) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function spanBySeconds(tl: Timeline, a: number, b: number): Span {
  const s0 = Math.max(0, Math.min(a, b));
  const s1 = Math.min(tl.total, Math.max(a, b));
  return { p0: s0 <= 0 ? 0 : posAt(tl, s0), p1: posAt(tl, s1), s0, s1 };
}

export function spanByEvents(tl: Timeline, p0: number, p1: number): Span {
  return { p0, p1, s0: p0 > 0 ? tl.secs[p0 - 1] : 0, s1: p1 > 0 ? tl.secs[p1 - 1] : 0 };
}

/** The five on the floor at an elapsed second. */
export function floorAt(tl: Timeline, sec: number): string[] {
  let last: TimelineStint | null = null;
  for (const st of tl.stints) {
    if (st.s0 <= sec && sec < st.s1) return st.players;
    if (st.s1 <= sec && (!last || st.s1 >= last.s1)) last = st;
  }
  return last?.players ?? [];
}

export interface Mix {
  pts: number;
  two: number;
  three: number;
  ft: number;
  /** Points on the possession after the other team's turnover or our steal. */
  offTov: number;
  /** Points on the possession after an offensive rebound. */
  second: number;
}

const emptyMix = (): Mix => ({ pts: 0, two: 0, three: 0, ft: 0, offTov: 0, second: 0 });

export interface WindowStats {
  spans: Span[];
  sec: number;
  us: StatLine;
  opp: StatLine;
  players: Record<string, StatLine>;
  /** [ours, theirs] */
  mix: [Mix, Mix];
  /** Event numbers (LogEvent.n) inside the window. */
  eventNs: Set<number>;
}

/** Everything that happened across one or more stretches of the game, including who was on the floor for it. */
export function windowStats(tl: Timeline, spans: Span[]): WindowStats {
  const { log } = tl;
  const us = emptyLine();
  const opp = emptyLine();
  const players: Record<string, StatLine> = {};
  const of = (id: string) => (players[id] ??= emptyLine());
  const mix: [Mix, Mix] = [emptyMix(), emptyMix()];
  const eventNs = new Set<number>();
  let sec = 0;

  for (const sp of spans) {
    sec += Math.max(0, sp.s1 - sp.s0);
    for (let p = sp.p0; p < sp.p1; p++) {
      const e = log.events[p];
      eventNs.add(e.n);
      if (e.s === 0) {
        bump(us, e.k, e);
        if (e.p) bump(of(e.p), e.k, e);
        const w = possWeight(e.k);
        if (w) {
          us.tp += w;
          for (const id of log.stints[e.l]?.players ?? []) of(id).tp += w;
        }
      } else bump(opp, e.k, e);
      const end = missEnd(log.events, p);
      if (end) {
        us[end === "o" ? "ro" : "rd"]++;
        for (const id of log.stints[e.l]?.players ?? []) of(id)[end === "o" ? "ro" : "rd"]++;
      }
      if (e.s === 0 && (e.k === "oreb" || e.k === "dreb")) {
        us.tb++;
        for (const id of log.stints[e.l]?.players ?? []) of(id).tb++;
      }
      const pts = pointsOf(e);
      if (pts <= 0) continue;
      const m = mix[e.s];
      m.pts += pts;
      if (e.k === "fg2") m.two += pts;
      else if (e.k === "fg3") m.three += pts;
      else m.ft += pts;
      const tag = tl.tags[p];
      if (tag) m[tag] += pts;
      if (log.hasClock) {
        for (const id of log.stints[e.l]?.players ?? []) {
          if (e.s === 0) of(id).pf += pts;
          else of(id).pa += pts;
        }
      }
    }
    for (const st of tl.stints) {
      const o = Math.min(st.s1, sp.s1) - Math.max(st.s0, sp.s0);
      if (o > 0) for (const id of st.players) of(id).sec += o;
    }
  }
  us.pf = us.pts;
  us.pa = opp.pts;
  us.sec = sec;
  return { spans, sec, us, opp, players, mix, eventNs };
}

/** Every stretch a set of players (one to five) was on the floor together. */
export function findLineup(tl: Timeline, ids: string[]): Span[] {
  if (!ids.length) return [];
  const out: Span[] = [];
  let run: TimelineStint[] = [];
  const flush = () => {
    if (!run.length) return;
    const la = run[0].idx;
    const lb = run[run.length - 1].idx;
    let p0 = -1;
    let p1 = -1;
    tl.log.events.forEach((e, p) => {
      if (e.l >= la && e.l <= lb) {
        if (p0 < 0) p0 = p;
        p1 = p + 1;
      }
    });
    const s0 = run[0].s0;
    const s1 = run[run.length - 1].s1;
    if (p0 < 0) {
      const at = posAt(tl, s0);
      out.push({ p0: at, p1: at, s0, s1 });
    } else out.push({ p0, p1, s0, s1 });
    run = [];
  };
  for (const st of tl.stints) {
    const has = ids.every((id) => st.players.includes(id));
    if (has && run.length && st.idx === run[run.length - 1].idx + 1) run.push(st);
    else {
      flush();
      if (has) run = [st];
    }
  }
  flush();
  return out;
}

/** "Q3 2:41" for an elapsed second (just the period when there is no clock). */
export function secLabel(tl: Timeline, sec: number): string {
  const { log, base } = tl;
  if (sec <= 0) return "Tip-off";
  let k = 0;
  while (k < log.periodLen.length - 1 && sec > base[k + 1]) k++;
  if (!log.hasClock) return periodLabel(k + 1);
  return `${periodLabel(k + 1)} ${clock(Math.max(0, log.periodLen[k] - (sec - base[k])))}`;
}

/** "Q2 4:30 to 2:10" when both ends are in the same period, otherwise both in full. */
export function rangeLabel(tl: Timeline, a: number, b: number): string {
  const x = secLabel(tl, a);
  const y = secLabel(tl, b);
  const [px, ...rx] = x.split(" ");
  const [py, ...ry] = y.split(" ");
  return tl.log.hasClock && px === py && rx.length && ry.length ? `${px} ${rx.join(" ")} to ${ry.join(" ")}` : `${x} to ${y}`;
}

/** URL-friendly moment: "Q3-2:41" with a clock, a 0-1 fraction without. */
export function momentCode(tl: Timeline, sec: number): string {
  if (!tl.log.hasClock) return (sec / (tl.total || 1)).toFixed(3);
  return secLabel(tl, sec).replace(" ", "-");
}

export function parseMoment(tl: Timeline, code: string): number | null {
  if (!tl.log.hasClock) {
    const f = Number(code);
    return Number.isFinite(f) && f >= 0 && f <= 1 ? f * tl.total : null;
  }
  if (code === "Tip-off") return 0;
  const m = /^(Q[1-4]|OT|[2-9]OT)-(\d{1,2}):(\d\d)$/.exec(code);
  if (!m) return null;
  const q = m[1][0] === "Q" ? Number(m[1][1]) : m[1] === "OT" ? 5 : Number(m[1][0]) + 4;
  const len = tl.log.periodLen[q - 1];
  if (len === undefined) return null;
  const left = Number(m[2]) * 60 + Number(m[3]);
  return Math.max(0, Math.min(tl.total, tl.base[q - 1] + len - Math.min(len, left)));
}

/** Plain-English read on one side's scoring in a window: how the points came and why the other side didn't stop it. */
export function explainWindow(ws: WindowStats, side: 0 | 1, usName: string, oppName: string): string[] {
  const S = side === 0 ? ws.us : ws.opp;
  const T = side === 0 ? ws.opp : ws.us;
  const sName = side === 0 ? usName : oppName;
  const tName = side === 0 ? oppName : usName;
  const m = ws.mix[side];
  const out: string[] = [];
  if (m.pts === 0) return [`${sName} did not score.`];

  const how = [m.two && `${m.two} on twos`, m.three && `${m.three} on threes`, m.ft && `${m.ft} at the line`].filter(Boolean).join(", ");
  out.push(`${sName} scored ${m.pts} (${how}) on ${S.fgm} of ${S.fga} shooting.`);

  const rest = m.pts - m.offTov - m.second;
  const src = [m.offTov && `${m.offTov} off ${tName} turnovers`, m.second && `${m.second} on second chances`, rest > 0 && `${rest} in the half court`].filter(Boolean).join(", ");
  out.push(`Where it came from: ${src}.`);

  const missed = Math.max(0, T.fga - T.fgm);
  const dead = Math.max(0, missed - T.oreb);
  const empty = T.tov + dead;
  const bits = [`${T.tov} turnover${T.tov === 1 ? "" : "s"}`];
  if (T.fga) bits.push(`${T.fgm} of ${T.fga} shooting`);
  if (S.stl) bits.push(`${S.stl} steal${S.stl === 1 ? "" : "s"} by ${sName}`);
  out.push(`${tName} had ${bits.join(", ")}.`);
  if (empty >= 3) {
    const share = T.tov / empty;
    out.push(
      share >= 0.5
        ? `Mostly turnovers: ${T.tov} of ${tName}'s ${empty} empty trips were giveaways.`
        : share <= 0.3
          ? `Mostly missed shots: ${dead} of ${tName}'s ${empty} empty trips were misses, only ${T.tov} giveaways.`
          : `A mix: ${T.tov} giveaways and ${dead} missed shots made up ${tName}'s ${empty} empty trips.`,
    );
  }
  return out;
}

/** Short tags for a run row. */
export function runTags(ws: WindowStats, side: 0 | 1, usName: string, oppName: string): string[] {
  const T = side === 0 ? ws.opp : ws.us;
  const tName = side === 0 ? oppName : usName;
  const m = ws.mix[side];
  const out: string[] = [];
  if (m.offTov) out.push(`${m.offTov} off turnovers`);
  if (m.second) out.push(`${m.second} second chance`);
  if (m.three) out.push(`${m.three / 3} three${m.three === 3 ? "" : "s"}`);
  out.push(`${tName} ${T.tov} TO, ${T.fgm}/${T.fga} FG`);
  return out;
}
