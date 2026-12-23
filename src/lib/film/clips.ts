// Player highlight clips from game film: the play-by-play says what happened and when on the game
// clock; the coach says where a few of those moments land in the video; everything else is estimated
// between those anchors. Pure functions, no network.

import { buildTimeline, secLabel } from "../stats/timeline";
import type { GameLog, LogEvent } from "../stats/types";

/** One confirmed point: this elapsed game second is at this second of the video. */
export interface Anchor {
  /** Elapsed game seconds (the play-by-play's own clock, counted up from tip-off). */
  sec: number;
  /** Seconds into the video. */
  at: number;
  /** The play-by-play event it was confirmed against; null for the tip-off anchor. */
  n: number | null;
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

export type MomentKind = "three" | "bucket" | "assist" | "steal" | "block" | "putback";

export interface Moment {
  /** The play-by-play event number. */
  n: number;
  kind: MomentKind;
  playerId: string;
  /** Elapsed game seconds (estimated from play order when the game had no clock). */
  sec: number;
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
];

/** Seconds of lead-in and tail around the moment when a clip plays. */
export const PRE_ROLL = 6;
export const POST_ROLL = 4;

/** Video seconds per game second when nothing better is known: stoppages and halftime make the video run longer than the clock. */
const DEFAULT_SLOPE = 1.5;
const MIN_SLOPE = 1;
const MAX_SLOPE = 3;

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
  const out: Moment[] = [];
  log.events.forEach((e, i) => {
    if (e.s !== 0 || !e.p) return;
    let kind: MomentKind | null = null;
    if ((e.k === "fg3" || e.k === "fg2") && e.m) kind = e.k === "fg3" ? "three" : "bucket";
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
    const sec = tl.secs[i];
    out.push({
      n: e.n,
      kind,
      playerId: e.p,
      sec,
      when: secLabel(tl, sec).replace(/^Tip-off$/, "Q1"),
      label: MOMENT_KINDS.find((k) => k.kind === kind)!.label.replace(/s$/, ""),
      withId: partner?.p ?? null,
    });
  });
  return out.sort((a, b) => a.sec - b.sec || a.n - b.n);
}

function slopeOf(a: Anchor[]): number {
  if (a.length < 2) return DEFAULT_SLOPE;
  const lo = a[0];
  const hi = a[a.length - 1];
  if (hi.sec - lo.sec < 60) return DEFAULT_SLOPE;
  return Math.min(MAX_SLOPE, Math.max(MIN_SLOPE, (hi.at - lo.at) / (hi.sec - lo.sec)));
}

/** Where an elapsed game second falls in the video, or null with no anchors to go on. Between anchors it is a straight line; past the ends it follows the overall pace. */
export function videoTime(anchors: Anchor[], sec: number): number | null {
  if (!anchors.length) return null;
  const a = [...anchors].sort((x, y) => x.sec - y.sec || x.at - y.at);
  const slope = slopeOf(a);
  const first = a[0];
  const last = a[a.length - 1];
  let at: number;
  if (sec <= first.sec) at = first.at - (first.sec - sec) * slope;
  else if (sec >= last.sec) at = last.at + (sec - last.sec) * slope;
  else {
    at = last.at;
    for (let i = 0; i < a.length - 1; i++) {
      const lo = a[i];
      const hi = a[i + 1];
      if (sec > hi.sec) continue;
      const span = hi.sec - lo.sec;
      at = span <= 0 ? hi.at : lo.at + ((sec - lo.sec) * (hi.at - lo.at)) / span;
      break;
    }
  }
  return Math.max(0, at);
}

/** Confirms a moment (or the tip-off, with n null), replacing any earlier confirmation of the same one. */
export function setAnchor(anchors: Anchor[], next: Anchor): Anchor[] {
  return [...anchors.filter((a) => (next.n === null ? a.n !== null : a.n !== next.n)), next].sort((x, y) => x.sec - y.sec);
}

export const dropAnchor = (anchors: Anchor[], n: number | null): Anchor[] => anchors.filter((a) => a.n !== n);

/** The moment whose position is least pinned down: the one furthest in game time from any anchor. */
export function nextToCheck(moments: Moment[], anchors: Anchor[]): Moment | null {
  const confirmed = new Set(anchors.map((a) => a.n));
  let best: Moment | null = null;
  let bestGap = -1;
  for (const m of moments) {
    if (confirmed.has(m.n)) continue;
    const gap = anchors.length ? Math.min(...anchors.map((a) => Math.abs(a.sec - m.sec))) : m.sec;
    if (gap > bestGap) {
      bestGap = gap;
      best = m;
    }
  }
  return best;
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

/** Every clip we can place in the video: moments through the anchors, plus the hand marks. */
export function buildClips(moments: Moment[], anchors: Anchor[], marks: Mark[]): Clip[] {
  const out: Clip[] = [];
  for (const m of moments) {
    const mine = anchors.find((a) => a.n === m.n);
    const at = mine ? mine.at : videoTime(anchors, m.sec);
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
