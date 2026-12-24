"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Anchor, Mark } from "@/lib/film/clips";
import { deleteFilm, saveFilm, saveReel, type Reel } from "@/lib/film/store";

export async function saveFilmAction(
  teamId: string,
  gameId: string,
  input: { video: string; anchors: Anchor[]; marks: Mark[] },
): Promise<{ error: string | null; videoId?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await saveFilm(supabase.schema("hoops"), teamId, gameId, input);
  if (!res.error) revalidatePath(`/teams/${teamId}/games/${gameId}/film`);
  return res;
}

export async function removeFilmAction(teamId: string, gameId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteFilm(supabase.schema("hoops"), teamId, gameId);
  if (!res.error) revalidatePath(`/teams/${teamId}/games/${gameId}/film`);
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
