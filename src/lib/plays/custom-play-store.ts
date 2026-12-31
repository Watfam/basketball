/** A team's own plays, built from scratch in the designer (hoops.team_plays), against any hoops-scoped client. */
import type { HoopsDb } from "./play-edits-store";
import type { PlayCategory } from "./category";
import type { LibraryPlay } from "./library";
import type { Frame } from "./types";

export type CustomPlayInput = {
  category: PlayCategory;
  name: string;
  vs: string;
  about: string;
  keys: string[];
  frames: Frame[];
};

export type CustomPlayRow = CustomPlayInput & { id: string; updatedAt: string };

export const NOT_READY =
  "Saving a new play needs a database update (migration 0049) that has not been applied yet. Nothing was lost: your changes are still on this screen.";

export function friendly(message: string): string {
  return /row-level security|permission denied|relation .*team_plays.* does not exist/i.test(message) ? NOT_READY : message;
}

const CATEGORIES: PlayCategory[] = ["offenseSystem", "man", "zone", "blob", "slob", "fullCourt", "late", "defenseSystem", "defense"];

function clean(input: CustomPlayInput): { ok: true; value: CustomPlayInput } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give it a name." };
  if (!input.frames.length) return { ok: false, error: "A play needs at least one step." };
  return {
    ok: true,
    value: {
      category: CATEGORIES.includes(input.category) ? input.category : "man",
      name,
      vs: input.vs.trim(),
      about: input.about.trim(),
      keys: input.keys.map((k) => k.trim()).filter(Boolean),
      frames: input.frames,
    },
  };
}

type Raw = { id: string; category: string; name: string; vs: string; about: string; keys: unknown; frames: unknown; updated_at: string };
const COLUMNS = "id, category, name, vs, about, keys, frames, updated_at";

function toRow(r: Raw): CustomPlayRow {
  return {
    id: r.id,
    category: (CATEGORIES.includes(r.category as PlayCategory) ? r.category : "man") as PlayCategory,
    name: r.name,
    vs: r.vs ?? "",
    about: r.about ?? "",
    keys: (r.keys ?? []) as string[],
    frames: r.frames as Frame[],
    updatedAt: r.updated_at,
  };
}

/** A custom play dressed up as a LibraryPlay, so every screen that already knows how to show, print or export one needs no change to also handle this. */
export function toLibraryPlay(row: CustomPlayRow): LibraryPlay {
  return { id: row.id, name: row.name, category: row.category, vs: row.vs, about: row.about, keys: row.keys, frames: row.frames };
}

export async function listCustomPlays(hoops: HoopsDb, teamId: string): Promise<CustomPlayRow[]> {
  const { data } = await hoops.from("team_plays").select(COLUMNS).eq("team_id", teamId).order("updated_at", { ascending: false });
  return ((data ?? []) as Raw[]).map(toRow);
}

export async function getCustomPlay(hoops: HoopsDb, teamId: string, id: string): Promise<CustomPlayRow | null> {
  const { data } = await hoops.from("team_plays").select(COLUMNS).eq("team_id", teamId).eq("id", id).maybeSingle();
  return data ? toRow(data as Raw) : null;
}

/** Every custom play a team has, keyed by id, for merging onto the library list in one pass instead of one query per play. */
export async function getCustomPlaysByIds(hoops: HoopsDb, teamId: string, ids: string[]): Promise<Record<string, CustomPlayRow>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await hoops.from("team_plays").select(COLUMNS).eq("team_id", teamId).in("id", unique);
  return Object.fromEntries(((data ?? []) as Raw[]).map((r) => [r.id, toRow(r)]));
}

/** Creates a play (no id) or updates one (id). Returns the id so a brand new play can keep saving to the same row. */
export async function saveCustomPlay(
  hoops: HoopsDb,
  teamId: string,
  id: string | null,
  input: CustomPlayInput,
  userId: string | null
): Promise<{ error: string | null; id: string | null }> {
  if (!teamId) return { error: "Missing team.", id: null };
  const checked = clean(input);
  if (!checked.ok) return { error: checked.error, id: null };
  const v = checked.value;
  const fields = { category: v.category, name: v.name, vs: v.vs, about: v.about, keys: v.keys, frames: v.frames, updated_at: new Date().toISOString() };
  if (id) {
    const { error } = await hoops.from("team_plays").update(fields).eq("team_id", teamId).eq("id", id);
    return error ? { error: friendly(error.message), id: null } : { error: null, id };
  }
  const { data, error } = await hoops.from("team_plays").insert({ ...fields, team_id: teamId, created_by: userId }).select("id").single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not save."), id: null };
  return { error: null, id: (data as { id: string }).id };
}

export async function deleteCustomPlay(hoops: HoopsDb, teamId: string, id: string): Promise<{ error: string | null }> {
  if (!teamId || !id) return { error: "Missing play." };
  const { error } = await hoops.from("team_plays").delete().eq("team_id", teamId).eq("id", id);
  return error ? { error: friendly(error.message) } : { error: null };
}
