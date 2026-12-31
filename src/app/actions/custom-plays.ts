"use server";

/** Save and delete a team's own from-scratch plays. */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteCustomPlay, saveCustomPlay, type CustomPlayInput } from "@/lib/plays/custom-play-store";

function refresh(teamId: string) {
  revalidatePath(`/teams/${teamId}/plays`, "page");
  revalidatePath(`/teams/${teamId}/plays/designer`, "page");
  revalidatePath(`/teams/${teamId}/plays/export`, "page");
}

export async function saveCustomPlayAction(teamId: string, id: string | null, input: CustomPlayInput): Promise<{ error: string | null; id: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in.", id: null };
  const res = await saveCustomPlay(supabase.schema("hoops"), teamId, id, input, user.id);
  if (!res.error) refresh(teamId);
  return res;
}

export async function deleteCustomPlayAction(teamId: string, id: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteCustomPlay(supabase.schema("hoops"), teamId, id);
  if (!res.error) refresh(teamId);
  return res;
}
