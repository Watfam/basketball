/**
 * Practice plan domain types.
 *
 * A plan is a title, an optional date, and an ordered list of blocks
 * stored as JSONB — deliberately not a normalized child table, since a
 * block is only ever read or written as part of its whole plan and never
 * queried on its own. Same reasoning as workouts.player_type_tags
 * elsewhere in this schema.
 *
 * minutes/notes/drillId are all optional on purpose. The first version of
 * this builder required all three per block and Matt's actual practice
 * notes (a flat list of drill names, nothing else) made clear that was
 * the wrong default — a coach writing a plan fast wants to type a name
 * and move to the next line, not fill out a form per drill.
 */

export type PracticeGoal = {
  target: number;
  unit?: string;
};

export type PracticeBlock = {
  label: string;
  minutes?: number;
  notes?: string;
  // Set when this block's name matched something in the shared drill
  // library — lets the session-player-style cues show up later without
  // the coach having to retype them.
  drillId?: string;
  // A drill or whiteboard diagram the team drew (hoops.team_diagrams), shown
  // in Run Practice and printed on the plan. Free-standing from drillId.
  diagramId?: string;
  // A group divider (Matt's blank-line-separated sections) rather than a
  // timed block — rendered differently, never counted in minutes or the
  // block count.
  isSection?: boolean;
  // A number to hit within this drill's minutes — "96 pts" for Olympic
  // Shooting in 3:00. Optional and free-standing from minutes: a goal
  // without a time limit is still a real goal (makes out of 10 attempts).
  goal?: PracticeGoal;
  // What kind of time this is — drives the colour bar and the PDF. On a
  // group header it applies to every drill in the group, unless a drill
  // sets its own.
  category?: PracticeCategoryKey;
};

export function totalMinutes(blocks: PracticeBlock[]): number {
  return blocks.reduce((sum, b) => sum + (b.isSection ? 0 : b.minutes ?? 0), 0);
}

export function emptyBlock(): PracticeBlock {
  return { label: "" };
}

/**
 * Strips rows with no label — an empty line left in the list shouldn't
 * save. Group headers are exempt: a header names the group that follows
 * it (see toRunnableSteps), not the row itself, so it's kept even blank
 * — dropping it would silently merge two groups back together.
 */
export function cleanBlocks(blocks: PracticeBlock[]): PracticeBlock[] {
  return blocks
    .filter((b) => b.isSection || b.label.trim().length > 0)
    .map((b) => ({
      label: b.label.trim(),
      ...(b.minutes ? { minutes: b.minutes } : {}),
      ...(b.notes?.trim() ? { notes: b.notes.trim() } : {}),
      ...(b.drillId ? { drillId: b.drillId } : {}),
      ...(b.diagramId && !b.isSection ? { diagramId: b.diagramId } : {}),
      ...(b.isSection ? { isSection: true } : {}),
      ...(b.category && CATEGORY_BY_KEY[b.category] ? { category: b.category } : {}),
      ...(b.goal?.target ? { goal: { target: b.goal.target, ...(b.goal.unit?.trim() ? { unit: b.goal.unit.trim() } : {}) } } : {}),
    }));
}

/**
 * Turns a pasted flat list — exactly how Matt already writes these in
 * Notes — into blocks. One drill per line; a blank line becomes a
 * section divider, matching the grouping he already uses instead of
 * forcing him to learn a new structure.
 *
 * Two blank lines in a row collapse to one divider rather than stacking
 * empty sections, and a divider never opens or closes the list — leading
 * and trailing blank lines are dropped.
 */
export function parsePastedList(text: string): PracticeBlock[] {
  const lines = text.split("\n").map((l) => l.trim());
  const blocks: PracticeBlock[] = [];

  lines.forEach((line) => {
    if (line === "") {
      const last = blocks[blocks.length - 1];
      if (blocks.length > 0 && !last.isSection) blocks.push({ label: "", isSection: true });
      return;
    }
    blocks.push({ label: line });
  });

  while (blocks.length > 0 && blocks[blocks.length - 1].isSection) blocks.pop();

  return blocks;
}

/**
 * A coach's own most-used drill names, ranked by how often they show up
 * across past plans for this team. Nothing to set up — it builds itself
 * from what's already been typed, so "Jump-Switch Mechanics" only ever
 * needs typing once before it's a tap away on every plan after.
 *
 * Deliberately separate from the shared hoops.drills library: "Celtic
 * drill," "4UP," "Cycle" are this coach's own shorthand, not something
 * that belongs in a library every other coach reads.
 */
export function frequentDrillNames(pastBlocks: PracticeBlock[][], limit = 8): string[] {
  const counts = new Map<string, number>();
  pastBlocks.forEach((blocks) => {
    blocks.forEach((b) => {
      if (b.isSection || !b.label.trim()) return;
      const key = b.label.trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  });

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name]) => name);
}

export type PracticeShapeKey = "standard" | "install" | "gameprep" | "recovery";

/**
 * Named percentage splits for the "Generate skeleton" quick-start. These
 * are structural shapes only — no drill names — because matching a
 * generic shape to a real drill needs the shared drill library tagged by
 * scheme concept (press, transition, half-court), and it isn't yet. A
 * wrong guess mid-practice is worse than a blank row, so the skeleton
 * only ever commits to names and minutes.
 */
export const PRACTICE_SHAPES: Record<
  PracticeShapeKey,
  { label: string; description: string; groups: { name: string; pct: number; category: PracticeCategoryKey }[] }
> = {
  standard: {
    label: "Standard",
    description: "Warmup, skill work, team concepts, scrimmage",
    groups: [
      { name: "Warmup", pct: 0.1, category: "warmup" },
      { name: "Ballhandling & Finishing", pct: 0.2, category: "skill" },
      { name: "Team Defense", pct: 0.25, category: "defense" },
      { name: "Team Offense", pct: 0.2, category: "offense" },
      { name: "Scrimmage", pct: 0.2, category: "scrimmage" },
      { name: "Free Throws", pct: 0.05, category: "skill" },
    ],
  },
  install: {
    label: "Install Day",
    description: "Heavy on teaching one new concept",
    groups: [
      { name: "Warmup", pct: 0.1, category: "warmup" },
      { name: "New Concept Walkthrough", pct: 0.35, category: "offense" },
      { name: "Team Defense Reps", pct: 0.25, category: "defense" },
      { name: "Live Reps", pct: 0.2, category: "scrimmage" },
      { name: "Conditioning", pct: 0.1, category: "conditioning" },
    ],
  },
  gameprep: {
    label: "Game Prep",
    description: "Scouting-driven, ends live",
    groups: [
      { name: "Warmup", pct: 0.1, category: "warmup" },
      { name: "Scout Defense", pct: 0.25, category: "defense" },
      { name: "Scout Offense", pct: 0.2, category: "offense" },
      { name: "Scrimmage — Game Situations", pct: 0.35, category: "situations" },
      { name: "Free Throws", pct: 0.1, category: "skill" },
    ],
  },
  recovery: {
    label: "Recovery",
    description: "Lighter load, shooting-heavy",
    groups: [
      { name: "Warmup", pct: 0.15, category: "warmup" },
      { name: "Shooting", pct: 0.3, category: "skill" },
      { name: "Skill Stations", pct: 0.3, category: "skill" },
      { name: "Free Throws", pct: 0.15, category: "skill" },
      { name: "Cool-Down", pct: 0.1, category: "conditioning" },
    ],
  },
};

/**
 * Names + times only, generated instantly from a chosen shape and total
 * duration. Each group becomes a header row (its name) followed by one
 * blank timed row sized to that group's share of the total — a fast
 * starting skeleton the coach fills in or splits further, never a
 * finished plan.
 */
export function generateSkeleton(shape: PracticeShapeKey, totalMinutes: number): PracticeBlock[] {
  const groups = PRACTICE_SHAPES[shape].groups;
  const { blocks } = groups.reduce(
    (acc, group, i) => {
      const minutes =
        i === groups.length - 1 ? totalMinutes - acc.allocated : Math.round(group.pct * totalMinutes);
      return {
        allocated: acc.allocated + minutes,
        blocks: [...acc.blocks, { label: group.name, isSection: true, category: group.category }, { label: "", minutes }],
      };
    },
    { allocated: 0, blocks: [] as PracticeBlock[] }
  );
  return blocks;
}

export type TaggedBlock = { block: PracticeBlock; groupId: number };

/**
 * Assigns every block a groupId, incremented at each header — so a
 * header and the rows that follow it (up to the next header) share one
 * id, and any rows before the very first header share id 0 ("ungrouped").
 * The one source of truth for "which group is this row in," shared by
 * rendering, the fill-a-blank-row quick-add, and the move-to-group
 * action — all three need to agree on where a group starts and ends.
 */
export function tagGroups(blocks: PracticeBlock[]): TaggedBlock[] {
  return blocks.reduce(
    (acc, block) => {
      const groupId = block.isSection ? acc.groupId + 1 : acc.groupId;
      return { groupId, entries: [...acc.entries, { block, groupId }] };
    },
    { groupId: 0, entries: [] as TaggedBlock[] }
  ).entries;
}

export type GroupOption = { groupId: number; name: string };

/**
 * One entry per group that actually exists in the plan, in document
 * order — "Ungrouped" for any leading rows before a first header (only
 * if there are any), then one per header, named after it. Powers the
 * "Move to group" picker: a coach relocating a drill needs the list of
 * real destinations, not the raw groupId numbers.
 */
export function groupOptions(blocks: PracticeBlock[]): GroupOption[] {
  const tagged = tagGroups(blocks);
  const options: GroupOption[] = [];
  if (tagged.some((t) => t.groupId === 0 && !t.block.isSection)) {
    options.push({ groupId: 0, name: "Ungrouped" });
  }
  tagged.forEach(({ block, groupId }) => {
    if (block.isSection) {
      options.push({ groupId, name: block.label.trim() || `Group ${options.length + 1}` });
    }
  });
  return options;
}

export type RunnableStep = {
  label: string;
  minutes?: number;
  notes?: string;
  groupName: string | null;
  goal?: PracticeGoal;
  diagramId?: string;
};

/**
 * Flattens blocks into the steps Run Practice actually steps through —
 * group headers become context on the drills that follow them rather
 * than steps of their own, and empty rows drop out.
 */
export function toRunnableSteps(blocks: PracticeBlock[]): RunnableStep[] {
  const { steps } = blocks.reduce(
    (acc, block) => {
      if (block.isSection) {
        return { groupName: block.label.trim() || null, steps: acc.steps };
      }
      if (!block.label.trim()) return acc;
      const step: RunnableStep = {
        label: block.label,
        minutes: block.minutes,
        notes: block.notes,
        groupName: acc.groupName,
        goal: block.goal,
        ...(block.diagramId ? { diagramId: block.diagramId } : {}),
      };
      return { groupName: acc.groupName, steps: [...acc.steps, step] };
    },
    { groupName: null as string | null, steps: [] as RunnableStep[] }
  );
  return steps;
}

/** Matches typed text against the shared drill library for the link suggestion. */
export function matchDrillName(
  query: string,
  drills: { id: string; name: string }[]
): { id: string; name: string } | null {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return null;
  return drills.find((d) => d.name.toLowerCase().includes(q) || q.includes(d.name.toLowerCase())) ?? null;
}


export type PracticeCategoryKey =
  | "warmup"
  | "skill"
  | "offense"
  | "defense"
  | "transition"
  | "scrimmage"
  | "conditioning"
  | "situations"
  | "other";

/** The kinds of time a practice is made of. The colours are shared by the app and the PDF. */
export const PRACTICE_CATEGORIES: { key: PracticeCategoryKey; label: string; color: string }[] = [
  { key: "warmup", label: "Warmup", color: "#7a8aa3" },
  { key: "skill", label: "Skill work", color: "#2f7d57" },
  { key: "offense", label: "Offense", color: "#2b5fb3" },
  { key: "defense", label: "Defense", color: "#c0482f" },
  { key: "transition", label: "Transition", color: "#d19a2a" },
  { key: "scrimmage", label: "Scrimmage", color: "#6b4aa0" },
  { key: "conditioning", label: "Conditioning", color: "#3d8f94" },
  { key: "situations", label: "Situations", color: "#b8527a" },
  { key: "other", label: "Other", color: "#8b93a3" },
];

export const CATEGORY_BY_KEY = Object.fromEntries(PRACTICE_CATEGORIES.map((c) => [c.key, c])) as Record<
  PracticeCategoryKey,
  (typeof PRACTICE_CATEGORIES)[number]
>;

/** The category a drill counts under: its own, else the one on the group header above it. */
export function effectiveCategory(blocks: PracticeBlock[], index: number): PracticeCategoryKey | undefined {
  const block = blocks[index];
  if (block.isSection) return block.category;
  if (block.category) return block.category;
  for (let i = index - 1; i >= 0; i--) if (blocks[i].isSection) return blocks[i].category;
  return undefined;
}

export type ShapeSegment = { category: PracticeCategoryKey | null; minutes: number };

/** The practice as a left-to-right run of coloured time — adjacent drills of one category merge into one segment. */
export function shapeSegments(blocks: PracticeBlock[]): ShapeSegment[] {
  const out: ShapeSegment[] = [];
  blocks.forEach((b, i) => {
    if (b.isSection || !b.minutes) return;
    const category = effectiveCategory(blocks, i) ?? null;
    const last = out[out.length - 1];
    if (last && last.category === category) last.minutes += b.minutes;
    else out.push({ category, minutes: b.minutes });
  });
  return out;
}

/** Minutes per category, largest first, for the legend under the bar. Time with no category is reported as null. */
export function categoryTotals(blocks: PracticeBlock[]): ShapeSegment[] {
  const totals = new Map<PracticeCategoryKey | null, number>();
  shapeSegments(blocks).forEach((s) => totals.set(s.category, (totals.get(s.category) ?? 0) + s.minutes));
  return [...totals.entries()].map(([category, minutes]) => ({ category, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/** "19:00" -> minutes after midnight, or null when it isn't a time. */
export function parseClock(value: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Minutes after midnight -> "7:10 PM" (wraps past midnight). */
export function formatClock(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  const h24 = Math.floor(t / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(t % 60).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

/** The wall-clock time each block starts at, given a start time; null for group headers and when no start time is set. */
export function clockStarts(blocks: PracticeBlock[], startTime: string | undefined): (string | null)[] {
  const start = parseClock(startTime);
  let elapsed = 0;
  return blocks.map((b) => {
    if (b.isSection || start === null) return null;
    const at = formatClock(start + elapsed);
    elapsed += b.minutes ?? 0;
    return at;
  });
}

export function endClock(blocks: PracticeBlock[], startTime: string | undefined): string | null {
  const start = parseClock(startTime);
  const total = totalMinutes(blocks);
  return start === null || total === 0 ? null : formatClock(start + total);
}

/** One scrimmage split: who is on each of the two teams. */
export type PracticeSplit = { id: string; teamA: string[]; teamB: string[] };

/** Plan-level details that sit beside the drill list. Stored in hoops.practice_plans.meta. */
export type PracticeMeta = {
  startTime?: string;
  offenseFocus?: string;
  defenseFocus?: string;
  teamNames?: [string, string];
  splits?: PracticeSplit[];
};

export const DEFAULT_TEAM_NAMES: [string, string] = ["Black", "White"];

const strOf = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const namesOf = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);

/** Reads whatever is in the meta column — nothing, an older plan, junk — into a clean object. Never throws. */
export function parsePracticeMeta(raw: unknown): PracticeMeta {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const meta: PracticeMeta = {};
  if (parseClock(strOf(r.startTime)) !== null) meta.startTime = strOf(r.startTime);
  if (strOf(r.offenseFocus)) meta.offenseFocus = strOf(r.offenseFocus);
  if (strOf(r.defenseFocus)) meta.defenseFocus = strOf(r.defenseFocus);
  if (Array.isArray(r.teamNames) && r.teamNames.length === 2 && r.teamNames.every((n) => typeof n === "string" && n.trim())) {
    meta.teamNames = [String(r.teamNames[0]).trim(), String(r.teamNames[1]).trim()];
  }
  if (Array.isArray(r.splits)) {
    const splits = r.splits.flatMap((s, i) => {
      if (!s || typeof s !== "object") return [];
      const o = s as Record<string, unknown>;
      const teamA = namesOf(o.teamA);
      const teamB = namesOf(o.teamB);
      return teamA.length || teamB.length ? [{ id: strOf(o.id) || `s${i}`, teamA, teamB }] : [];
    });
    if (splits.length) meta.splits = splits;
  }
  return meta;
}

/** The meta that gets saved — empty splits and blank fields dropped, so an untouched plan stores nothing. */
export function cleanPracticeMeta(meta: PracticeMeta): PracticeMeta {
  return parsePracticeMeta(meta);
}

export function isEmptyMeta(meta: PracticeMeta): boolean {
  return Object.keys(cleanPracticeMeta(meta)).length === 0;
}

/** Deals everyone onto two teams, as even as it can be, in random order. `random` is injectable for tests. */
export function shuffleSplit(players: string[], random: () => number = Math.random): { teamA: string[]; teamB: string[] } {
  const deck = [...players];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const half = Math.ceil(deck.length / 2);
  return { teamA: deck.slice(0, half), teamB: deck.slice(half) };
}
