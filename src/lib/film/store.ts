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
