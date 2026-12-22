/** A team's own drills and whiteboard diagrams (hoops.team_diagrams), against any hoops-scoped client. */
import type { HoopsDb } from "./play-edits-store";
import { FORMATIONS, formationFrame } from "./formations";
import type { Frame } from "./types";

export type DiagramKind = "drill" | "board";
export type CourtSize = "half" | "full";

export type DiagramInput = {
  kind: DiagramKind;
  name: string;
  about: string;
  keys: string[];
  tags: string[];
  minutes: number | null;
  court: CourtSize;
  frames: Frame[];
};

export type DiagramRow = DiagramInput & { id: string; updatedAt: string };

export const NOT_READY =
  "Saving drills needs a database update (migration 0042) that has not been applied yet. Nothing was lost: your changes are still on this screen.";

export function friendly(message: string): string {
  return /row-level security|permission denied|relation .*team_diagrams.* does not exist/i.test(message) ? NOT_READY : message;
}

/** Splits "Warm-up, 3 on 3, #defense" into clean, de-duplicated tags. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(",")) {
    const t = raw.trim().replace(/^#/, "").replace(/\s+/g, " ");
    if (!t || t.length > 30) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, 12);
}

export function clean(input: DiagramInput): { ok: true; value: DiagramInput } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give it a name." };
  if (!input.frames.length) return { ok: false, error: "A drill needs at least one step." };
  const minutes = input.minutes == null || !Number.isFinite(input.minutes) ? null : Math.round(input.minutes);
  if (minutes != null && (minutes < 1 || minutes > 240)) return { ok: false, error: "Minutes should be between 1 and 240." };
  return {
    ok: true,
    value: {
      kind: input.kind === "board" ? "board" : "drill",
      name,
      about: input.about.trim(),
      keys: input.keys.map((k) => k.trim()).filter(Boolean),
      tags: parseTags(input.tags.join(",")),
      minutes,
      court: input.court === "full" ? "full" : "half",
      frames: input.frames,
    },
  };
}

type Raw = { id: string; kind: string; name: string; about: string; keys: unknown; tags: unknown; minutes: number | null; court: string; frames: unknown; updated_at: string };
const COLUMNS = "id, kind, name, about, keys, tags, minutes, court, frames, updated_at";

function toRow(r: Raw): DiagramRow {
  return {
    id: r.id,
    kind: r.kind === "board" ? "board" : "drill",
    name: r.name,
    about: r.about ?? "",
    keys: (r.keys ?? []) as string[],
    tags: (r.tags ?? []) as string[],
    minutes: r.minutes,
    court: r.court === "full" ? "full" : "half",
    frames: r.frames as Frame[],
    updatedAt: r.updated_at,
  };
}

export async function listDiagrams(hoops: HoopsDb, teamId: string): Promise<DiagramRow[]> {
  const { data } = await hoops.from("team_diagrams").select(COLUMNS).eq("team_id", teamId).order("updated_at", { ascending: false });
  return ((data ?? []) as Raw[]).map(toRow);
}

export async function getDiagram(hoops: HoopsDb, teamId: string, id: string): Promise<DiagramRow | null> {
  const { data } = await hoops.from("team_diagrams").select(COLUMNS).eq("team_id", teamId).eq("id", id).maybeSingle();
  return data ? toRow(data as Raw) : null;
}

/** Creates a diagram (no id) or updates one (id). Returns the id so a brand new drill can keep saving to the same row. */
export async function saveDiagram(
  hoops: HoopsDb,
  teamId: string,
  id: string | null,
  input: DiagramInput,
  userId: string | null
): Promise<{ error: string | null; id: string | null }> {
  if (!teamId) return { error: "Missing team.", id: null };
  const checked = clean(input);
  if (!checked.ok) return { error: checked.error, id: null };
  const v = checked.value;
  const fields = { kind: v.kind, name: v.name, about: v.about, keys: v.keys, tags: v.tags, minutes: v.minutes, court: v.court, frames: v.frames, updated_at: new Date().toISOString() };
  if (id) {
    const { error } = await hoops.from("team_diagrams").update(fields).eq("team_id", teamId).eq("id", id);
    return error ? { error: friendly(error.message), id: null } : { error: null, id };
  }
  const { data, error } = await hoops.from("team_diagrams").insert({ ...fields, team_id: teamId, created_by: userId }).select("id").single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not save."), id: null };
  return { error: null, id: (data as { id: string }).id };
}

export async function deleteDiagram(hoops: HoopsDb, teamId: string, id: string): Promise<{ error: string | null }> {
  if (!teamId || !id) return { error: "Missing drill." };
  const { error } = await hoops.from("team_diagrams").delete().eq("team_id", teamId).eq("id", id);
  return error ? { error: friendly(error.message) } : { error: null };
}

/** A fresh drill starts as one step with five players spread out and nobody guarding them: a drill is mostly cones and arrows, and a coach removes the players they do not need. */
export function blankDrillFrames(): Frame[] {
  const fiveOut = FORMATIONS.find((f) => f.id === "5-out")!;
  const base: Frame = { offense: fiveOut.offense.map((o) => ({ id: o.id, pos: { ...o.pos } })), defense: [], ballHolder: "O1", lines: [], note: "" };
  return [{ ...formationFrame(fiveOut, base), note: "" }];
}

export type DiagramOption = { id: string; name: string; minutes: number | null; kind: DiagramKind };

/** Just enough to pick a drill from a list, without hauling every step of every drill along. */
export async function listDiagramOptions(hoops: HoopsDb, teamId: string): Promise<DiagramOption[]> {
  const { data } = await hoops.from("team_diagrams").select("id, name, minutes, kind").eq("team_id", teamId).order("name", { ascending: true });
  return ((data ?? []) as Array<{ id: string; name: string; minutes: number | null; kind: string }>).map((r) => ({ id: r.id, name: r.name, minutes: r.minutes, kind: r.kind === "board" ? "board" : "drill" }));
}

/** The diagrams a practice plan points at, keyed by id. A deleted one is simply missing. */
export async function getDiagramsByIds(hoops: HoopsDb, teamId: string, ids: string[]): Promise<Record<string, DiagramRow>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await hoops.from("team_diagrams").select(COLUMNS).eq("team_id", teamId).in("id", unique);
  return Object.fromEntries(((data ?? []) as Raw[]).map((r) => [r.id, toRow(r)]));
}
