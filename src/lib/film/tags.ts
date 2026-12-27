/** What a coach says each shot was: the offensive action and the defense it came against. The AI makes a first guess at the action only (a defense cannot be read from one panning camera); the coach confirms or fixes the action and picks the defense by hand. */

export const ACTIONS = [
  "Ball screen",
  "Back screen",
  "Off-ball screen",
  "Dribble handoff",
  "Isolation",
  "Post up",
  "Drive and kick",
  "Cut or backdoor",
  "Transition",
  "Putback",
  "Out of bounds",
] as const;

export type DefenseKind = "man" | "zone" | "press" | "other";

export const DEFENSES: { id: string; kind: DefenseKind }[] = [
  { id: "Man to man", kind: "man" },
  { id: "2-3 zone", kind: "zone" },
  { id: "3-2 zone", kind: "zone" },
  { id: "1-3-1 zone", kind: "zone" },
  { id: "1-2-2 zone", kind: "zone" },
  { id: "2-1-2 zone", kind: "zone" },
  { id: "Box-and-1", kind: "other" },
  { id: "Half-court trap", kind: "press" },
  { id: "Full-court press", kind: "press" },
  { id: "None (fast break)", kind: "other" },
];

const ACTION_IDS: readonly string[] = ACTIONS;
const DEFENSE_IDS = DEFENSES.map((d) => d.id);

/** What the AI says about a shot. */
export interface Guess {
  action: string | null;
}

export interface Tag extends Guess {
  /** The defense, always the coach's own call. */
  defense: string | null;
  /** The stat-log event number of the shot. */
  n: number;
  /** What the AI first said, kept so accuracy can be measured. Null for a tag the coach made alone. */
  ai: Guess | null;
  /** True once a coach has looked at it (tapped Right, or changed it). */
  reviewed: boolean;
}

const known = (list: readonly string[], v: unknown): string | null => (typeof v === "string" && list.includes(v) ? v : null);
const guess = (v: unknown): Guess => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { action: known(ACTION_IDS, o.action) };
};

/** Drops anything in stored JSON that is not the shape we wrote, so a bad row cannot break the page. */
export function cleanTags(v: unknown): Tag[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  const out: Tag[] = [];
  for (const t of v) {
    if (!t || typeof t.n !== "number" || !Number.isFinite(t.n) || seen.has(t.n)) continue;
    seen.add(t.n);
    out.push({ n: t.n, ...guess(t), defense: known(DEFENSE_IDS, t.defense), ai: t.ai ? guess(t.ai) : null, reviewed: t.reviewed === true });
  }
  return out;
}

/** The worker's answers: one guess per shot it could read. */
export function cleanResults(v: unknown): (Guess & { n: number })[] {
  if (!Array.isArray(v)) return [];
  return v.filter((r) => r && typeof r.n === "number" && Number.isFinite(r.n)).map((r) => ({ n: r.n, ...guess(r) }));
}

/** The tags to show: what the coach has saved, plus the AI's guess for every shot the coach has not looked at yet. */
export function withGuesses(stored: Tag[], results: (Guess & { n: number })[]): Tag[] {
  const have = new Map(stored.map((t) => [t.n, t]));
  const out = [...stored];
  for (const r of results) {
    if (have.has(r.n) || !r.action) continue;
    out.push({ n: r.n, action: r.action, defense: null, ai: { action: r.action }, reviewed: false });
  }
  return out;
}

export type Verdict = "open" | "right" | "fixed" | "coach";

export function verdict(t: Tag): Verdict {
  if (!t.reviewed) return "open";
  if (!t.ai) return "coach";
  return t.ai.action === t.action ? "right" : "fixed";
}

/** The coach confirms the AI's guess as it stands. */
export const confirmTag = (t: Tag): Tag => ({ ...t, reviewed: true });

/** The coach changes one field; the AI's original guess stays for the accuracy count (the defense is not part of it). */
export const editTag = (t: Tag, field: "action" | "defense", value: string | null): Tag => ({ ...t, [field]: value, reviewed: true });

export function upsertTag(tags: Tag[], next: Tag): Tag[] {
  return tags.some((t) => t.n === next.n) ? tags.map((t) => (t.n === next.n ? next : t)) : [...tags, next];
}

export interface Accuracy {
  right: number;
  fixed: number;
  open: number;
  /** Whole percent of reviewed AI guesses that were right; null before any are reviewed. */
  pct: number | null;
}

export function accuracy(tags: Tag[]): Accuracy {
  let right = 0;
  let fixed = 0;
  let open = 0;
  for (const t of tags) {
    const v = verdict(t);
    if (v === "right") right++;
    else if (v === "fixed") fixed++;
    else if (v === "open") open++;
  }
  return { right, fixed, open, pct: right + fixed > 0 ? Math.round((right / (right + fixed)) * 100) : null };
}

/** The shot facts the report needs. */
export interface ShotFact {
  n: number;
  made: boolean;
  three: boolean;
}

export interface Split {
  label: string;
  att: number;
  made: number;
  pct: number;
  ns: number[];
}

function splitBy(shots: ShotFact[], tags: Tag[], field: "action" | "defense"): Split[] {
  const byN = new Map(tags.map((t) => [t.n, t]));
  const groups = new Map<string, ShotFact[]>();
  for (const s of shots) {
    const label = byN.get(s.n)?.[field];
    if (!label) continue;
    groups.set(label, [...(groups.get(label) ?? []), s]);
  }
  return [...groups.entries()]
    .map(([label, list]) => {
      const made = list.filter((s) => s.made).length;
      return { label, att: list.length, made, pct: Math.round((made / list.length) * 100), ns: list.map((s) => s.n) };
    })
    .sort((a, b) => b.att - a.att || a.label.localeCompare(b.label));
}

export const byDefense = (shots: ShotFact[], tags: Tag[]) => splitBy(shots, tags, "defense");
export const byAction = (shots: ShotFact[], tags: Tag[]) => splitBy(shots, tags, "action");

/** Fewer shots than this and a percentage says nothing. */
export const MIN_SAMPLE = 4;

export interface Finding {
  text: string;
  /** The shots the finding is about, so the page can offer to play them. */
  ns: number[];
}

/** Plain-language findings, worked out from the tags as they stand. Only calls out a split with enough shots behind it. */
export function report(shots: ShotFact[], tags: Tag[]): Finding[] {
  const out: Finding[] = [];
  const defs = byDefense(shots, tags);
  const acts = byAction(shots, tags);
  const tagged = defs.reduce((n, d) => n + d.att, 0);
  if (defs.length > 0) {
    const top = defs[0];
    out.push({ text: `Most shots came against ${top.label}: ${top.att} of ${tagged} tagged (${Math.round((top.att / tagged) * 100)}%). We shot ${top.made} for ${top.att} (${top.pct}%).`, ns: top.ns });
  }
  const zones = defs.filter((d) => DEFENSES.find((x) => x.id === d.label)?.kind === "zone");
  const zoneAtt = zones.reduce((n, d) => n + d.att, 0);
  const zoneMade = zones.reduce((n, d) => n + d.made, 0);
  const mans = defs.filter((d) => d.label === "Man to man");
  if (zoneAtt >= MIN_SAMPLE && mans.length && mans[0].att >= MIN_SAMPLE) {
    const zp = Math.round((zoneMade / zoneAtt) * 100);
    const diff = zp - mans[0].pct;
    if (Math.abs(diff) >= 5) {
      out.push({
        text: `Against any zone we shot ${zoneMade} for ${zoneAtt} (${zp}%), ${diff > 0 ? "better" : "worse"} than the ${mans[0].pct}% against man to man.`,
        ns: zones.flatMap((d) => d.ns),
      });
    }
  }
  for (const d of defs) {
    if (d.att < MIN_SAMPLE || d === defs[0]) continue;
    out.push({ text: `Against ${d.label}: ${d.made} for ${d.att} (${d.pct}%).`, ns: d.ns });
  }
  const sure = acts.filter((a) => a.att >= MIN_SAMPLE).sort((a, b) => b.pct - a.pct || b.att - a.att);
  if (sure.length >= 2) {
    const best = sure[0];
    const worst = sure[sure.length - 1];
    out.push({ text: `Best look: ${best.label}, ${best.made} for ${best.att} (${best.pct}%).`, ns: best.ns });
    if (worst.pct < best.pct) out.push({ text: `Weakest look: ${worst.label}, ${worst.made} for ${worst.att} (${worst.pct}%).`, ns: worst.ns });
  } else if (sure.length === 1) {
    out.push({ text: `${sure[0].label} was the most common action: ${sure[0].made} for ${sure[0].att} (${sure[0].pct}%).`, ns: sure[0].ns });
  }
  return out;
}

export interface TagWindow {
  n: number;
  start: number;
  end: number;
  /** Who took the shot and how it went, so the AI knows which team to watch. */
  hint?: string;
}

/** Cleans the clip windows the app asks the worker to look at. */
export function cleanWindows(v: unknown): TagWindow[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((w) => w && [w.n, w.start, w.end].every((x) => typeof x === "number" && Number.isFinite(x)) && w.end > w.start && w.end - w.start <= 60)
    .map((w) => ({ n: w.n, start: Math.max(0, Math.floor(w.start)), end: Math.ceil(w.end), ...(typeof w.hint === "string" && w.hint.trim() ? { hint: w.hint.trim().slice(0, 100) } : {}) }))
    .slice(0, 400);
}
