/** The database work for a game's film, against any hoops-scoped client. */

import type { Anchor, Mark } from "./clips";
import { youtubeId } from "./clips";
import { cleanResults, cleanTags, cleanWindows, type Guess, type Tag, type TagWindow } from "./tags";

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
  return v.filter((a) => a && num(a.sec) && num(a.at) && (a.n === null || num(a.n))).map((a) => (a.auto === true ? { sec: a.sec, at: a.at, n: a.n ?? null, auto: true } : { sec: a.sec, at: a.at, n: a.n ?? null }));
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

export type SyncStatus = "none" | "queued" | "working" | "done" | "failed";

export interface FilmSync {
  status: SyncStatus;
  error: string | null;
  samples: { t: number; c: number }[];
  finishedAt: string | null;
}

const SYNC_STATUSES: SyncStatus[] = ["none", "queued", "working", "done", "failed"];

export const SYNC_NOT_READY = "Auto-sync needs a database update (migration 0047) that has not been run yet. Run it in the Supabase SQL editor and this fills in.";

function cleanSamples(v: unknown): { t: number; c: number }[] {
  if (!Array.isArray(v)) return [];
  return v.filter((r) => r && num(r.t) && num(r.c)).map((r) => ({ t: r.t, c: r.c })).slice(0, 5000);
}

/** The scoreboard-reading job for a game's film. Null before migration 0047, so the page still works without it. */
export async function loadSync(hoops: HoopsDb, teamId: string, gameId: string): Promise<FilmSync | null> {
  const { data, error } = await hoops
    .from("game_film")
    .select("sync_status, sync_error, sync_samples, sync_finished_at")
    .eq("team_id", teamId)
    .eq("game_id", gameId)
    .maybeSingle();
  if (error || !data) return null;
  const status = SYNC_STATUSES.includes(data.sync_status) ? (data.sync_status as SyncStatus) : "none";
  return { status, error: data.sync_error ?? null, samples: cleanSamples(data.sync_samples), finishedAt: data.sync_finished_at ?? null };
}

export async function requestSync(hoops: HoopsDb, teamId: string, gameId: string): Promise<{ error: string | null }> {
  const { data, error } = await hoops
    .from("game_film")
    .update({ sync_status: "queued", sync_error: null, sync_requested_at: new Date().toISOString() })
    .eq("team_id", teamId)
    .eq("game_id", gameId)
    .select("id");
  if (error) return { error: /sync_status|column/i.test(error.message) ? SYNC_NOT_READY : error.message };
  if (!data || data.length === 0) return { error: "Link the video first." };
  return { error: null };
}

export type TagStatus = SyncStatus;

export interface FilmTags {
  /** What the coach has saved. */
  tags: Tag[];
  /** The worker's guesses, one per shot it could read. */
  results: (Guess & { n: number })[];
  status: TagStatus;
  error: string | null;
  finishedAt: string | null;
}

export const TAGS_NOT_READY = "Shot breakdown needs a database update (migration 0048) that has not been run yet. Run it in the Supabase SQL editor and this fills in.";

/** The shot tags for a game's film. Null before migration 0048, so the page still works without it. */
export async function loadTags(hoops: HoopsDb, teamId: string, gameId: string): Promise<FilmTags | null> {
  const { data, error } = await hoops
    .from("game_film")
    .select("tags, tag_status, tag_error, tag_results, tag_finished_at")
    .eq("team_id", teamId)
    .eq("game_id", gameId)
    .maybeSingle();
  if (error || !data) return null;
  const status = SYNC_STATUSES.includes(data.tag_status) ? (data.tag_status as TagStatus) : "none";
  return { tags: cleanTags(data.tags), results: cleanResults(data.tag_results), status, error: data.tag_error ?? null, finishedAt: data.tag_finished_at ?? null };
}

export async function saveTags(hoops: HoopsDb, teamId: string, gameId: string, tags: Tag[]): Promise<{ error: string | null }> {
  const { data, error } = await hoops
    .from("game_film")
    .update({ tags: cleanTags(tags).slice(0, 600), updated_at: new Date().toISOString() })
    .eq("team_id", teamId)
    .eq("game_id", gameId)
    .select("id");
  if (error) return { error: /tags|column/i.test(error.message) ? TAGS_NOT_READY : error.message };
  if (!data || data.length === 0) return { error: "Link the video first." };
  return { error: null };
}

export async function requestTags(hoops: HoopsDb, teamId: string, gameId: string, windows: TagWindow[]): Promise<{ error: string | null }> {
  const clean = cleanWindows(windows);
  if (clean.length === 0) return { error: "There are no shots lined up with the video yet. Line up a few plays first." };
  const { data, error } = await hoops
    .from("game_film")
    .update({ tag_status: "queued", tag_error: null, tag_request: clean, tag_requested_at: new Date().toISOString() })
    .eq("team_id", teamId)
    .eq("game_id", gameId)
    .select("id");
  if (error) return { error: /tag_|column/i.test(error.message) ? TAGS_NOT_READY : error.message };
  if (!data || data.length === 0) return { error: "Link the video first." };
  return { error: null };
}

export interface FilmSummary {
  gameId: string;
  videoId: string;
  anchors: Anchor[];
  marks: Mark[];
}

/** Every game of the team that has a video linked. */
export async function listFilms(hoops: HoopsDb, teamId: string): Promise<{ films: FilmSummary[]; notReady: boolean; error: string | null }> {
  const { data, error } = await hoops.from("game_film").select("game_id, video_id, anchors, marks").eq("team_id", teamId);
  if (error) return MISSING.test(error.message) ? { films: [], notReady: true, error: null } : { films: [], notReady: false, error: error.message };
  const films = (data ?? []).map((r: { game_id: string; video_id: string; anchors: unknown; marks: unknown }) => ({
    gameId: r.game_id,
    videoId: r.video_id,
    anchors: cleanAnchors(r.anchors),
    marks: cleanMarks(r.marks),
  }));
  return { films, notReady: false, error: null };
}

export interface ReelClip {
  start: number;
  end: number;
  label: string;
  when: string;
  /** The YouTube video this clip is cut from, for a reel that runs through several games; the reel's own video when absent. */
  v?: string;
  /** Short name of the game it is from, shown on the reel when it spans several. */
  g?: string;
}

export interface Reel {
  title: string;
  subtitle: string;
  videoId: string;
  clips: ReelClip[];
}

export type Mp4Status = "none" | "queued" | "working" | "done" | "failed";

export interface ReelMp4 {
  status: Mp4Status;
  /** Public address of the finished file, once there is one. */
  url: string | null;
  error: string | null;
}

export const MP4_NOT_READY = "Making an MP4 needs a database update (migration 0045) that has not been run yet. Run it in the Supabase SQL editor and the button works.";

export const REEL_NOT_READY = "Sharing a reel needs a database update (migration 0044) that has not been run yet. Run it in the Supabase SQL editor and the Share button works.";
const REEL_MISSING = /row-level security|permission denied|function .*get_film_reel.* does not exist|relation .*film_reels.* does not exist|could not find the (table|function)/i;

export function cleanReelClips(v: unknown): ReelClip[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((c) => c && num(c.start) && num(c.end) && c.end > c.start)
    .slice(0, 150)
    .map((c) => {
      const v = typeof c.v === "string" ? youtubeId(c.v) : null;
      const g = typeof c.g === "string" ? c.g.trim().slice(0, 24) : "";
      return { start: Math.max(0, Math.floor(c.start)), end: Math.ceil(c.end), label: String(c.label ?? "").slice(0, 80), when: String(c.when ?? "").slice(0, 40), ...(v ? { v } : {}), ...(g ? { g } : {}) };
    });
}

export async function saveReel(hoops: HoopsDb, teamId: string, gameId: string, userId: string, input: Reel, wantMp4 = false): Promise<{ id: string } | { error: string }> {
  const videoId = youtubeId(input.videoId);
  const clips = cleanReelClips(input.clips);
  if (!videoId || clips.length === 0) return { error: "There are no clips to share yet." };
  const { data, error } = await hoops
    .from("film_reels")
    .insert({ team_id: teamId, game_id: gameId, created_by: userId, title: input.title.slice(0, 120), subtitle: input.subtitle.slice(0, 160), video_id: videoId, clips, ...(wantMp4 ? { mp4_status: "queued", mp4_requested_at: new Date().toISOString() } : {}) })
    .select("id")
    .single();
  if (error) {
    if (/mp4_(status|requested_at)/.test(error.message)) return { error: MP4_NOT_READY };
    return { error: REEL_MISSING.test(error.message) ? REEL_NOT_READY : error.message };
  }
  return { id: data.id as string };
}

export async function setReelMp4(hoops: HoopsDb, reelId: string, status: Mp4Status, error: string | null): Promise<void> {
  await hoops.from("film_reels").update({ mp4_status: status, mp4_error: error }).eq("id", reelId);
}

export function mp4PublicUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const name = path.split("/").pop() ?? "highlights.mp4";
  return `${base}/storage/v1/object/public/reels/${path.split("/").map(encodeURIComponent).join("/")}?download=${encodeURIComponent(name)}`;
}

const STATUSES: Mp4Status[] = ["none", "queued", "working", "done", "failed"];

function readMp4(row: { mp4_status?: unknown; mp4_path?: unknown; mp4_error?: unknown }): ReelMp4 {
  const status = STATUSES.includes(row.mp4_status as Mp4Status) ? (row.mp4_status as Mp4Status) : "none";
  const path = typeof row.mp4_path === "string" && row.mp4_path ? row.mp4_path : null;
  return { status: status === "done" && !path ? "failed" : status, url: status === "done" && path ? mp4PublicUrl(path) : null, error: typeof row.mp4_error === "string" ? row.mp4_error : null };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getReel(hoops: { rpc: (fn: string, args: Record<string, unknown>) => any }, id: string): Promise<(Reel & { mp4: ReelMp4 }) | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!UUID.test(id)) return null;
  const { data } = await hoops.rpc("get_film_reel", { reel_id: id });
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  const clips = cleanReelClips(row.clips);
  if (!youtubeId(row.video_id) || clips.length === 0) return null;
  return { title: String(row.title), subtitle: String(row.subtitle ?? ""), videoId: row.video_id, clips, mp4: readMp4(row) };
}

export interface ReelRow {
  id: string;
  gameId: string;
  title: string;
  subtitle: string;
  createdAt: string;
  clips: ReelClip[];
  mp4: ReelMp4;
  bytes: number | null;
  keep: boolean;
  finishedAt: string | null;
}

export const STORAGE_NOT_READY = "Highlights storage needs a database update (migration 0046) that has not been run yet. Run it in the Supabase SQL editor and this page fills in.";

/** Every reel a team has made, newest first, with the MP4 and storage details. */
export async function listReels(hoops: HoopsDb, teamId: string): Promise<{ reels: ReelRow[]; error: string | null }> {
  const { data, error } = await hoops
    .from("film_reels")
    .select("id, game_id, title, subtitle, created_at, clips, mp4_status, mp4_path, mp4_error, mp4_bytes, mp4_keep, mp4_finished_at")
    .eq("team_id", teamId)
    .order("created_at", { ascending: false });
  if (error) return { reels: [], error: /mp4_(bytes|keep|finished_at)/.test(error.message) ? STORAGE_NOT_READY : REEL_MISSING.test(error.message) ? REEL_NOT_READY : error.message };
  const reels = (data ?? []).map(
    (r: Record<string, unknown>): ReelRow => ({
      id: String(r.id),
      gameId: String(r.game_id),
      title: String(r.title),
      subtitle: String(r.subtitle ?? ""),
      createdAt: String(r.created_at),
      clips: cleanReelClips(r.clips),
      mp4: readMp4(r),
      bytes: typeof r.mp4_bytes === "number" ? r.mp4_bytes : r.mp4_bytes ? Number(r.mp4_bytes) : null,
      keep: r.mp4_keep === true,
      finishedAt: typeof r.mp4_finished_at === "string" ? r.mp4_finished_at : null,
    }),
  );
  return { reels, error: null };
}
