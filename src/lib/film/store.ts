/** The database work for a game's film, against any hoops-scoped client. */

import type { Anchor, Mark } from "./clips";
import { youtubeId } from "./clips";

export type HoopsDb = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Film {
  videoId: string;
  anchors: Anchor[];
  marks: Mark[];
}

export const FILM_NOT_READY = "Game film needs a database update (migration 0043) that has not been run yet. Run it in the Supabase SQL editor and this page fills in.";
const MISSING = /row-level security|permission denied|relation .*game_film.* does not exist|could not find the table/i;

export type FilmLoad = { status: "ok"; film: Film | null } | { status: "not-ready" } | { status: "error"; message: string };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Drops anything in stored JSON that is not the shape we wrote, so a bad row cannot break the page. */
export function cleanAnchors(v: unknown): Anchor[] {
  if (!Array.isArray(v)) return [];
  return v.filter((a) => a && num(a.sec) && num(a.at) && (a.n === null || num(a.n))).map((a) => ({ sec: a.sec, at: a.at, n: a.n ?? null }));
}

export function cleanMarks(v: unknown): Mark[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((m) => m && typeof m.id === "string" && num(m.at))
    .map((m) => ({ id: String(m.id).slice(0, 40), at: m.at, playerId: typeof m.playerId === "string" ? m.playerId : null, label: String(m.label ?? "").slice(0, 80) }));
}

export async function loadFilm(hoops: HoopsDb, teamId: string, gameId: string): Promise<FilmLoad> {
  const { data, error } = await hoops.from("game_film").select("video_id, anchors, marks").eq("team_id", teamId).eq("game_id", gameId).maybeSingle();
  if (error) return MISSING.test(error.message) ? { status: "not-ready" } : { status: "error", message: error.message };
  if (!data) return { status: "ok", film: null };
  return { status: "ok", film: { videoId: data.video_id, anchors: cleanAnchors(data.anchors), marks: cleanMarks(data.marks) } };
}

export async function saveFilm(hoops: HoopsDb, teamId: string, gameId: string, input: { video: string; anchors: Anchor[]; marks: Mark[] }): Promise<{ error: string | null; videoId?: string }> {
  const videoId = youtubeId(input.video);
  if (!videoId) return { error: "That does not look like a YouTube link." };
  const { error } = await hoops.from("game_film").upsert(
    {
      team_id: teamId,
      game_id: gameId,
      video_id: videoId,
      anchors: cleanAnchors(input.anchors).slice(0, 500),
      marks: cleanMarks(input.marks).slice(0, 500),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "game_id" },
  );
  if (error) return { error: MISSING.test(error.message) ? FILM_NOT_READY : error.message };
  return { error: null, videoId };
}

export async function deleteFilm(hoops: HoopsDb, teamId: string, gameId: string): Promise<{ error: string | null }> {
  const { error } = await hoops.from("game_film").delete().eq("team_id", teamId).eq("game_id", gameId);
  return { error: error ? error.message : null };
}

export interface ReelClip {
  start: number;
  end: number;
  label: string;
  when: string;
}

export interface Reel {
  title: string;
  subtitle: string;
  videoId: string;
  clips: ReelClip[];
}

export const REEL_NOT_READY = "Sharing a reel needs a database update (migration 0044) that has not been run yet. Run it in the Supabase SQL editor and the Share button works.";
const REEL_MISSING = /row-level security|permission denied|function .*get_film_reel.* does not exist|relation .*film_reels.* does not exist|could not find the (table|function)/i;

export function cleanReelClips(v: unknown): ReelClip[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((c) => c && num(c.start) && num(c.end) && c.end > c.start)
    .slice(0, 150)
    .map((c) => ({ start: Math.max(0, Math.floor(c.start)), end: Math.ceil(c.end), label: String(c.label ?? "").slice(0, 80), when: String(c.when ?? "").slice(0, 40) }));
}

export async function saveReel(hoops: HoopsDb, teamId: string, gameId: string, userId: string, input: Reel): Promise<{ id: string } | { error: string }> {
  const videoId = youtubeId(input.videoId);
  const clips = cleanReelClips(input.clips);
  if (!videoId || clips.length === 0) return { error: "There are no clips to share yet." };
  const { data, error } = await hoops
    .from("film_reels")
    .insert({ team_id: teamId, game_id: gameId, created_by: userId, title: input.title.slice(0, 120), subtitle: input.subtitle.slice(0, 160), video_id: videoId, clips })
    .select("id")
    .single();
  if (error) return { error: REEL_MISSING.test(error.message) ? REEL_NOT_READY : error.message };
  return { id: data.id as string };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getReel(hoops: { rpc: (fn: string, args: Record<string, unknown>) => any }, id: string): Promise<Reel | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!UUID.test(id)) return null;
  const { data } = await hoops.rpc("get_film_reel", { reel_id: id });
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  const clips = cleanReelClips(row.clips);
  if (!youtubeId(row.video_id) || clips.length === 0) return null;
  return { title: String(row.title), subtitle: String(row.subtitle ?? ""), videoId: row.video_id, clips };
}
