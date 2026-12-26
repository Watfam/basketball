"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fullness, mb, REEL_CAP_BYTES, usedBytes } from "@/lib/film/storage";
import type { Anchor, Mark } from "@/lib/film/clips";
import { dispatchReelJob } from "@/lib/film/dispatch";
import { deleteFilm, getReel, listReels, loadSync, loadTags, requestSync, requestTags, saveFilm, saveReel, saveTags, setReelMp4, type FilmSync, type FilmTags, type Reel, type ReelMp4 } from "@/lib/film/store";
import type { Tag, TagWindow } from "@/lib/film/tags";

export async function saveFilmAction(
  teamId: string,
  gameId: string,
  input: { video: string; anchors: Anchor[]; marks: Mark[] },
): Promise<{ error: string | null; videoId?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await saveFilm(supabase.schema("hoops"), teamId, gameId, input);
  if (!res.error) {
    revalidatePath(`/teams/${teamId}/games/${gameId}/film`);
    revalidatePath(`/teams/${teamId}/film`, "layout");
  }
  return res;
}

export async function removeFilmAction(teamId: string, gameId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteFilm(supabase.schema("hoops"), teamId, gameId);
  if (!res.error) {
    revalidatePath(`/teams/${teamId}/games/${gameId}/film`);
    revalidatePath(`/teams/${teamId}/film`, "layout");
  }
  return res;
}

export async function shareReelAction(
  teamId: string,
  gameId: string,
  input: Reel,
): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  return saveReel(supabase.schema("hoops"), teamId, gameId, user.id, input);
}

/** Saves the reel as a shareable link and starts the job that cuts it into a downloadable MP4. */
export async function makeReelMp4Action(
  teamId: string,
  gameId: string,
  input: Reel,
): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const hoops = supabase.schema("hoops");
  const { reels } = await listReels(hoops, teamId);
  const used = usedBytes(reels.map((r) => ({ mp4Status: r.mp4.status, bytes: r.bytes })));
  if (fullness(used) === "full") {
    return { error: `Reel storage is full (${mb(used)} of ${mb(REEL_CAP_BYTES)} MB). Delete some reels under Film, Reels first.` };
  }
  const saved = await saveReel(hoops, teamId, gameId, user.id, input, true);
  if ("error" in saved) return saved;
  const sent = await dispatchReelJob(saved.id);
  if (sent.error) {
    await setReelMp4(hoops, saved.id, "failed", sent.error);
    return { error: sent.error };
  }
  return saved;
}

export async function reelMp4StatusAction(reelId: string): Promise<ReelMp4 | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const reel = await getReel(supabase.schema("hoops"), reelId);
  return reel ? reel.mp4 : null;
}

/** Asks the Mac worker to read the scoreboard clock out of this game's video. */
export async function requestSyncAction(teamId: string, gameId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  return requestSync(supabase.schema("hoops"), teamId, gameId);
}

export async function syncStatusAction(teamId: string, gameId: string): Promise<FilmSync | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return loadSync(supabase.schema("hoops"), teamId, gameId);
}

/** Saves what the coach decided about each shot. */
export async function saveTagsAction(teamId: string, gameId: string, tags: Tag[]): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  return saveTags(supabase.schema("hoops"), teamId, gameId, tags);
}

/** Asks the Mac worker to watch these stretches of the video and guess the action and defense on each shot. */
export async function requestTagsAction(teamId: string, gameId: string, windows: TagWindow[]): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  return requestTags(supabase.schema("hoops"), teamId, gameId, windows);
}

export async function tagStatusAction(teamId: string, gameId: string): Promise<FilmTags | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return loadTags(supabase.schema("hoops"), teamId, gameId);
}
