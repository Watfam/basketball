"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deletes reels for good: the MP4 files first, then the rows (which also ends their share links). */
export async function deleteReelsAction(teamId: string, ids: string[]): Promise<{ error: string | null; deleted: number }> {
  const clean = [...new Set(ids)].filter((id) => UUID.test(id)).slice(0, 100);
  if (clean.length === 0) return { error: "Pick at least one reel.", deleted: 0 };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in.", deleted: 0 };
  const hoops = supabase.schema("hoops");

  const { data: rows, error: readError } = await hoops.from("film_reels").select("id, mp4_path").eq("team_id", teamId).in("id", clean);
  if (readError) return { error: readError.message, deleted: 0 };
  const mine = (rows ?? []) as { id: string; mp4_path: string | null }[];
  if (mine.length === 0) return { error: "Those reels are already gone.", deleted: 0 };

  const paths = mine.map((r) => r.mp4_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { error } = await supabase.storage.from("reels").remove(paths);
    if (error) return { error: `Could not remove the video files: ${error.message}`, deleted: 0 };
  }
  const { error } = await hoops.from("film_reels").delete().eq("team_id", teamId).in("id", mine.map((r) => r.id));
  if (error) return { error: error.message, deleted: 0 };
  revalidatePath(`/teams/${teamId}/highlights`);
  return { error: null, deleted: mine.length };
}

export async function setReelKeepAction(teamId: string, id: string, keep: boolean): Promise<{ error: string | null }> {
  if (!UUID.test(id)) return { error: "That reel does not exist." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const { error } = await supabase.schema("hoops").from("film_reels").update({ mp4_keep: keep }).eq("team_id", teamId).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/teams/${teamId}/highlights`);
  return { error: null };
}
