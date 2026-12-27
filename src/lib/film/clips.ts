// Player highlight clips from game film: the play-by-play says what happened and when it was keyed in;
// the coach says where a few of those moments land in the video; everything else is estimated between
// those anchors. The game clock stops for timeouts and whistles and the video does not, so the time each
// play was keyed in (real time) is what gets lined up, one stretch of play at a time. Pure functions, no network.

import { buildTimeline, secLabel } from "../stats/timeline";
import type { GameLog, LogEvent } from "../stats/types";

/** One confirmed point: this elapsed game second is at this second of the video. */
export interface Anchor {
  /** Play seconds when it was saved. Positions are worked out again from n, so this only matters for the tip-off (0). */
  sec: number;
  /** Seconds into the video. */
  at: number;
  /** The play-by-play event it was confirmed against; null for the tip-off anchor. */
  n: number | null;
  /** Lined up by reading the scoreboard in the video, not confirmed by a person. */
  auto?: boolean;
}

/** A clip the coach marked by hand, for something the play-by-play does not have. */
export interface Mark {
  id: string;
  /** Seconds into the video where it happens. */
  at: number;
  /** Log player id; null when it is not tied to one player. */
  playerId: string | null;
  label: string;
}

export type MomentKind = "three" | "bucket" | "assist" | "steal" | "block" | "putback" | "freethrow";

export interface Moment {
  /** The play-by-play event number. */
  n: number;
  kind: MomentKind;
  playerId: string;
  /** Seconds on the play clock: real time between plays (long breaks trimmed), or elapsed game time on a log that has no entry times. */
  sec: number;
  /** Which unbroken stretch of play it is in: a new one starts each period and after any long break. */
  seg: number;
  /** Video seconds per play second to assume with nothing better to go on. */
  rate: number;
  /** "Q2 4:12", or just "Q2" without a clock. */
  when: string;
  label: string;
  /** The teammate on the other end, for an assist or an assisted bucket. */
  withId: string | null;
}

export const MOMENT_KINDS: { kind: MomentKind; label: string }[] = [
  { kind: "three", label: "Threes" },
  { kind: "bucket", label: "Buckets" },
  { kind: "assist", label: "Assists" },
  { kind: "steal", label: "Steals" },
  { kind: "block", label: "Blocks" },
  { kind: "putback", label: "Putbacks" },
  { kind: "freethrow", label: "Free throws" },
];

/** Seconds of lead-in and tail around the moment when a clip plays. */
export const PRE_ROLL = 8;
export const POST_ROLL = 4;

/** Without entry times, stoppages make the video run longer than the game clock. */
const CLOCK_RATE = 1.5;
const MIN_SLOPE = 0.5;
const MAX_SLOPE = 2;
/** Longest gap between two plays counted as real time, and the shorter one allowed between periods. */
const WITHIN_CAP = 240;
const BETWEEN_CAP = 120;

/** Longest stoppage (timeout, injury, review) believed when the entry clock and the game clock disagree. */
const STOP_CAP = 90;
/** What to assume for a longer disagreement: the scorekeeper paused the video, not the game. */
const PAUSED_GUESS = 12;
const BETWEEN_GUESS = 60;

/**
 * Where every play sits on the play clock, and which stretch of play it belongs to (one per period).
 * Stat entry is not video time: the keyer pauses and skips around. So the gap between two plays is built
 * from what the game clock proves (the video ran at least that long) plus a stoppage read off the entry
 * times, believed only up to a timeout's length. A pause shows up as a gap far beyond that and is mostly
 * thrown away; a skip shows up as less than the game clock allows and is raised to it.
 */
export function playClock(log: GameLog): { secs: number[]; segs: number[]; wall: boolean } {
  const ev = log.events;
  const timed = ev.length > 0 && ev.every((e) => typeof e.w === "number");
  if (!timed) return { secs: buildTimeline(log).secs, segs: ev.map((e) => e.q - 1), wall: false };
  const game = log.hasClock ? buildTimeline(log).secs : null;
  const secs: number[] = [];
  const segs: number[] = [];
  let t = 0;
  ev.forEach((e, i) => {
    if (i > 0) {
      const prev = ev[i - 1];
      const wall = Math.max(0, (e.w as number) - (prev.w as number));
      const newPeriod = e.q !== prev.q;
      if (game) {
        const g = Math.max(0, game[i] - game[i - 1]);
        const stop = wall - g;
        const cap = newPeriod ? BETWEEN_CAP : STOP_CAP;
        const extra = stop <= 0 ? 0 : stop <= cap ? stop : newPeriod ? BETWEEN_GUESS : PAUSED_GUESS;
        t += g + extra;
      } else {
        t += Math.min(wall, newPeriod ? BETWEEN_CAP : WITHIN_CAP);
      }
    }
    secs.push(t);
    segs.push(e.q - 1);
  });
  return { secs, segs, wall: true };
}

export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:embed|live|shorts|v)\/([\w-]{11})/.exec(u.pathname);
      id = m ? m[1] : null;
    }
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** A link that opens the video at a second, on a phone or a laptop. */
export const watchUrl = (id: string, at: number) => `https://youtu.be/${id}?t=${Math.max(0, Math.floor(at))}`;

function assistPartner(events: LogEvent[], i: number): LogEvent | null {
  const e = events[i];
  const want = e.k === "ast" ? ["fg2", "fg3"] : ["ast"];
  for (const j of [i - 1, i + 1, i - 2, i + 2]) {
    const o = events[j];
    if (o && o.s === 0 && o.q === e.q && o.c === e.c && want.includes(o.k) && (o.k === "ast" || o.m) && o.p && o.p !== e.p) return o;
  }
  return null;
}

/** Every highlight-worthy thing one of our players did, in game order. */
export function highlightMoments(log: GameLog): Moment[] {
  const tl = buildTimeline(log);
  const pc = playClock(log);
  const out: Moment[] = [];
  log.events.forEach((e, i) => {
    if (e.s !== 0 || !e.p) return;
    let kind: MomentKind | null = null;
    if ((e.k === "fg3" || e.k === "fg2") && e.m) kind = e.k === "fg3" ? "three" : "bucket";
    else if (e.k === "ft" && e.m) kind = "freethrow";
    else if (e.k === "ast") kind = "assist";
    else if (e.k === "stl") kind = "steal";
    else if (e.k === "blk") kind = "block";
    if (!kind) return;
    // A made shot right after an offensive rebound by the same player is a putback.
    if (kind === "bucket") {
      const prev = log.events[i - 1];
      if (prev && prev.k === "oreb" && prev.p === e.p && prev.q === e.q) kind = "putback";
    }
    const partner = kind === "assist" || kind === "three" || kind === "bucket" || kind === "putback" ? assistPartner(log.events, i) : null;
    out.push({
      n: e.n,
      kind,
      playerId: e.p,
      sec: pc.secs[i],
      seg: pc.segs[i],
      rate: pc.wall ? 1 : CLOCK_RATE,
      when: secLabel(tl, tl.secs[i]).replace(/^Tip-off$/, "Q1"),
      label: MOMENT_KINDS.find((k) => k.kind === kind)!.label.replace(/s$/, ""),
      withId: partner?.p ?? null,
    });
  });
  return out.sort((a, b) => a.sec - b.sec || a.n - b.n);
}

/** One of our field-goal attempts, made or missed, placed on the same play clock as the highlight moments. */
export interface ShotMoment extends Moment {
  made: boolean;
  three: boolean;
  /** Where it was taken, feet in the half-court frame; null when the stat sheet has no spot for it. */
  x: number | null;
  y: number | null;
}

/** Every shot our players took, in game order. Each carries the same `n` the stat log gave it, so a made one lines up with its highlight anchor. */
export function shotMoments(log: GameLog): ShotMoment[] {
  const tl = buildTimeline(log);
  const pc = playClock(log);
  const out: ShotMoment[] = [];
  log.events.forEach((e, i) => {
    if (e.s !== 0 || !e.p || (e.k !== "fg2" && e.k !== "fg3")) return;
    const made = !!e.m;
    out.push({
      n: e.n,
      kind: e.k === "fg3" ? "three" : "bucket",
      playerId: e.p,
      sec: pc.secs[i],
      seg: pc.segs[i],
      rate: pc.wall ? 1 : CLOCK_RATE,
      when: secLabel(tl, tl.secs[i]).replace(/^Tip-off$/, "Q1"),
      label: `${e.k === "fg3" ? "Three" : "Two"} ${made ? "made" : "missed"}`,
      withId: null,
      made,
      three: e.k === "fg3",
      x: e.x ?? null,
      y: e.y ?? null,
    });
  });
  return out.sort((a, b) => a.sec - b.sec || a.n - b.n);
}

interface Placed {
  sec: number;
  seg: number;
  at: number;
  n: number | null;
}

/** The anchors as positions on the play clock, whatever clock they were saved against. An anchor whose play is gone is dropped. */
function resolve(moments: Moment[], anchors: Anchor[]): Placed[] {
  const byN = new Map(moments.map((m) => [m.n, m]));
  const out: Placed[] = [];
  for (const a of anchors) {
    if (a.n === null) out.push({ sec: 0, seg: 0, at: a.at, n: null });
    else {
      const m = byN.get(a.n);
      if (m) out.push({ sec: m.sec, seg: m.seg, at: a.at, n: a.n });
    }
  }
  return out.sort((x, y) => x.sec - y.sec || x.at - y.at);
}

/** Straight lines between points, and past the ends at the pace the points show (or the default pace when they are too close to say). */
function line(a: Placed[], sec: number, rate: number): number {
  const first = a[0];
  const last = a[a.length - 1];
  const slope = last.sec - first.sec >= 120 ? Math.min(MAX_SLOPE, Math.max(MIN_SLOPE, (last.at - first.at) / (last.sec - first.sec))) : rate;
  if (sec <= first.sec) return first.at - (first.sec - sec) * slope;
  if (sec >= last.sec) return last.at + (sec - last.sec) * slope;
  for (let i = 0; i < a.length - 1; i++) {
    const lo = a[i];
    const hi = a[i + 1];
    if (sec > hi.sec) continue;
    const span = hi.sec - lo.sec;
    return span <= 0 ? hi.at : lo.at + ((sec - lo.sec) * (hi.at - lo.at)) / span;
  }
  return last.at;
}

function placeWith(m: Moment, pts: Placed[]): number | null {
  if (!pts.length) return null;
  const own = pts.find((p) => p.n === m.n);
  if (own) return own.at;
  const same = pts.filter((p) => p.seg === m.seg);
  return Math.max(0, line(same.length ? same : pts, m.sec, m.rate));
}

/** Where a moment falls in the video, or null with no anchors to go on. Anchors in the same stretch of play win; a stretch with none leans on the rest. */
export function placeMoment(moments: Moment[], anchors: Anchor[], m: Moment): number | null {
  return placeWith(m, resolve(moments, anchors));
}

/** Confirms a moment (or the tip-off, with n null), replacing any earlier confirmation of the same one. */
export function setAnchor(anchors: Anchor[], next: Anchor): Anchor[] {
  return [...anchors.filter((a) => (next.n === null ? a.n !== null : a.n !== next.n)), next].sort((x, y) => x.sec - y.sec);
}

export const dropAnchor = (anchors: Anchor[], n: number | null): Anchor[] => anchors.filter((a) => a.n !== n);

export interface AnchorImport {
  /** Existing anchors with the imported ones laid over them. */
  anchors: Anchor[];
  /** Imported timings that match a play in this game. */
  used: number;
  /** Imported timings for plays this game does not have, left out. */
  unmatched: number;
  /** Existing timings an imported one replaced. */
  replaced: number;
}

/** Reads pasted timings: a JSON list of {n, sec, at}, or text with that list inside it (such as the SQL file). Imported timings win over the same play already lined up; everything else is kept. */
export function importAnchors(text: string, moments: Moment[], existing: Anchor[]): AnchorImport | { error: string } {
  const open = text.indexOf("[");
  const close = text.lastIndexOf("]");
  if (open < 0 || close <= open) return { error: "That does not look like a list of timings." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(open, close + 1));
  } catch {
    return { error: "Could not read that. Paste the timings exactly as they were given." };
  }
  if (!Array.isArray(raw)) return { error: "That does not look like a list of timings." };
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const byN = new Map(moments.map((m) => [m.n, m]));
  const incoming = new Map<number, Anchor>();
  let unmatched = 0;
  for (const r of raw) {
    if (!r || !num(r.n) || !num(r.at) || r.at < 0) continue;
    const m = byN.get(r.n);
    if (!m) unmatched++;
    else incoming.set(m.n, { sec: m.sec, at: r.at, n: m.n });
  }
  if (!incoming.size) return { error: unmatched ? "None of those timings match plays in this game. Is it the right game?" : "No timings found in that." };
  const replaced = existing.filter((a) => a.n !== null && incoming.has(a.n)).length;
  const kept = existing.filter((a) => a.n === null || !incoming.has(a.n));
  const anchors = [...kept, ...incoming.values()].sort((x, y) => x.sec - y.sec);
  return { anchors, used: incoming.size, unmatched, replaced };
}

interface Stretch {
  /** Seconds the video runs longer (or shorter) than the stats say between the two plays pinned around a moment; 0 outside them. */
  drift: number;
  /** 1 for a moment halfway between those pins, 0 at either. */
  middle: number;
  /** Play seconds to the nearest pin in the same period. */
  gap: number;
}

function stretchAround(pts: Placed[], m: Moment): Stretch {
  const same = pts.filter((p) => p.seg === m.seg);
  const lo = [...same].reverse().find((p) => p.sec <= m.sec);
  const hi = same.find((p) => p.sec >= m.sec);
  const gap = Math.min(...same.map((p) => Math.abs(p.sec - m.sec)));
  if (!lo || !hi || hi.sec <= lo.sec) return { drift: 0, middle: 0, gap };
  const drift = hi.at - lo.at - (hi.sec - lo.sec) * m.rate;
  return { drift, middle: Math.min(m.sec - lo.sec, hi.sec - m.sec) / ((hi.sec - lo.sec) / 2), gap };
}

/** The moment to check next: the first one in a stretch of play nothing is confirmed in yet. After that, the one that most improves the estimate: in the middle of two pins whose video and stats disagree on how long it took (a timeout, a skipped stretch, a stat batch), or else the one furthest from a pin. */
export function nextToCheck(moments: Moment[], anchors: Anchor[], skip: number[] = []): Moment | null {
  const pts = resolve(moments, anchors);
  const done = new Set([...pts.map((p) => p.n), ...skip]);
  const bare = moments.find((m) => !done.has(m.n) && !pts.some((p) => p.seg === m.seg));
  if (bare) return bare;
  let best: Moment | null = null;
  let bestScore = -1;
  for (const m of moments) {
    if (done.has(m.n)) continue;
    const st = stretchAround(pts, m);
    const score = Math.abs(st.drift) * st.middle + 0.2 * st.gap;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** Why a moment is worth checking, when it sits between two pins whose video and stats disagree by a lot; null otherwise. */
export function checkReason(moments: Moment[], anchors: Anchor[], m: Moment): string | null {
  const st = stretchAround(resolve(moments, anchors), m);
  if (Math.abs(st.drift) < 20 || st.middle === 0) return null;
  const secs = Math.round(Math.abs(st.drift));
  const span = secs >= 90 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : `${secs}s`;
  return `Between your two nearest pins the video runs ${span} ${st.drift > 0 ? "longer" : "shorter"} than the stats say, probably a timeout or a skipped stretch. A pin here pins down where.`;
}

/** How many stretches of play (periods, and any long break inside one) have a confirmed play in them. */
export function coverage(moments: Moment[], anchors: Anchor[]): { done: number; total: number } {
  const pts = resolve(moments, anchors);
  const all = new Set(moments.map((m) => m.seg));
  return { done: [...all].filter((g) => pts.some((p) => p.seg === g)).length, total: all.size };
}

/** How much of the game sits close to a confirmed play: plays within this many play-seconds of one, in their own period. */
export function reach(moments: Moment[], anchors: Anchor[], within = 120): { near: number; total: number } {
  const pts = resolve(moments, anchors);
  const near = moments.filter((m) => pts.some((p) => p.seg === m.seg && Math.abs(p.sec - m.sec) <= within)).length;
  return { near, total: moments.length };
}

export interface Fit {
  /** Confirmed plays that could be tested against the others. */
  tested: number;
  /** Seconds the estimate missed by, typical and worst. */
  typical: number;
  worst: number;
}

/** How well the estimate holds: take each confirmed play out, place it from the rest, and see how far off it lands. */
export function fitCheck(moments: Moment[], anchors: Anchor[]): Fit | null {
  const pts = resolve(moments, anchors);
  const byN = new Map(moments.map((m) => [m.n, m]));
  const errs: number[] = [];
  for (const p of pts) {
    if (p.n === null) continue;
    const rest = pts.filter((q) => q !== p);
    if (!rest.some((q) => q.seg === p.seg)) continue;
    const guess = placeWith(byN.get(p.n) as Moment, rest);
    if (guess !== null) errs.push(Math.abs(guess - p.at));
  }
  if (!errs.length) return null;
  errs.sort((a, b) => a - b);
  return { tested: errs.length, typical: errs[Math.floor((errs.length - 1) / 2)], worst: errs[errs.length - 1] };
}

export interface Clip {
  id: string;
  playerId: string | null;
  /** What kind of play it is; null for a hand mark. */
  kind: MomentKind | null;
  label: string;
  when: string;
  /** Seconds into the video where it happens. */
  at: number;
  /** True when the coach confirmed this one rather than it being estimated. */
  confirmed: boolean;
  start: number;
  end: number;
}

export function clipWindow(at: number): { start: number; end: number } {
  return { start: Math.max(0, Math.floor(at - PRE_ROLL)), end: Math.ceil(at + POST_ROLL) };
}

export type Pace = "tight" | "standard" | "long";

/** Seconds before and after the moment for each pace. Estimated clips get 2 extra seconds of lead-in since their time can be off. */
export const PACES: { pace: Pace; label: string; pre: number; post: number }[] = [
  { pace: "tight", label: "Tight", pre: 5, post: 2 },
  { pace: "standard", label: "Standard", pre: PRE_ROLL, post: POST_ROLL },
  { pace: "long", label: "Long", pre: 10, post: 7 },
];

/** The same clips with their windows reset to the chosen pace. */
export function applyPace(clips: Clip[], pace: Pace): Clip[] {
  const p = PACES.find((x) => x.pace === pace) ?? PACES[1];
  return clips.map((c) => {
    const pre = p.pre + (c.confirmed || pace === "standard" ? 0 : 2);
    return { ...c, start: Math.max(0, Math.floor(c.at - pre)), end: Math.ceil(c.at + p.post) };
  });
}

/** Every clip we can place in the video: moments through the anchors, plus the hand marks. */
export function buildClips(moments: Moment[], anchors: Anchor[], marks: Mark[]): Clip[] {
  const out: Clip[] = [];
  for (const m of moments) {
    const mine = anchors.find((a) => a.n === m.n);
    const at = mine ? mine.at : placeMoment(moments, anchors, m);
    if (at === null) continue;
    out.push({ id: `e${m.n}`, playerId: m.playerId, kind: m.kind, label: m.label, when: m.when, at, confirmed: !!mine, ...clipWindow(at) });
  }
  for (const k of marks) out.push({ id: k.id, playerId: k.playerId, kind: null, label: k.label, when: "Marked", at: k.at, confirmed: true, ...clipWindow(k.at) });
  return out.sort((a, b) => a.at - b.at);
}

export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
};

/** A list a coach can text to a player's family: one line per clip, each a link that opens the video at the play. */
export function highlightsText(who: string, game: string, id: string, clips: Clip[]): string {
  const lines = clips.map((c) => `${c.when} ${c.label} ${watchUrl(id, c.start)}`);
  return [`${who} - ${game}`, ...lines].join("\n");
}

export interface ReelSegment {
  start: number;
  end: number;
  /** The plays inside this stretch, in order. */
  labels: string[];
  /** The video this stretch is cut from, when the reel spans more than one. */
  v?: string;
  /** Which game it is from, when the reel spans more than one. */
  g?: string;
}

/**
 * Clips as continuous runs: clips that touch or overlap play as a single stretch so there is no reload between them.
 * A reel can run through several videos: each video's stretches stay together, in the order the videos first appear.
 */
export function reelSegments(clips: { start: number; end: number; label: string; v?: string; g?: string }[]): ReelSegment[] {
  const videos: string[] = [];
  for (const c of clips) if (!videos.includes(c.v ?? "")) videos.push(c.v ?? "");
  const out: ReelSegment[] = [];
  for (const v of videos) {
    let last: ReelSegment | undefined;
    for (const c of clips.filter((x) => (x.v ?? "") === v).sort((a, b) => a.start - b.start)) {
      if (last && c.start <= last.end + 1) {
        last.end = Math.max(last.end, c.end);
        last.labels.push(c.label);
      } else {
        last = { start: c.start, end: c.end, labels: [c.label], ...(c.v ? { v: c.v } : {}), ...(c.g ? { g: c.g } : {}) };
        out.push(last);
      }
    }
  }
  return out;
}
