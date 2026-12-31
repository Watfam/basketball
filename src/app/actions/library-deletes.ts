"use server";

/** Permanently removing a library play for every team, and undoing that. RLS (migration 0050) limits writes to a coach anywhere. */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteLibraryPlays, restoreLibraryPlays } from "@/lib/plays/library-deletes-store";

/** Only the acting coach's own team paths — every team's /plays route already reads fresh on each
 * request (these pages call cookies() via createClient, which forces dynamic rendering), so there is
 * nothing stale to bust anywhere else. Mirrors saveMasterOverrideAction, which has the same
 * every-team impact. */
function refresh(teamId: string) {
  revalidatePath(`/teams/${teamId}/plays`, "page");
  revalidatePath(`/teams/${teamId}/plays/export`, "page");
  revalidatePath(`/teams/${teamId}/plays/[playId]`, "page");
  revalidatePath(`/teams/${teamId}/plays/designer`, "page");
}

/** Permanently removes a library play from every team's view, not just the caller's own. */
export async function deleteLibraryPlayAction(teamId: string, libraryPlayId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteLibraryPlays(supabase.schema("hoops"), [libraryPlayId]);
  if (!res.error) refresh(teamId);
  return res;
}

export async function restoreLibraryPlayAction(teamId: string, libraryPlayId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await restoreLibraryPlays(supabase.schema("hoops"), [libraryPlayId]);
  if (!res.error) refresh(teamId);
  return res;
}
