"use server";

/** Save and delete a team's own drills and whiteboard diagrams. */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteDiagram, saveDiagram, type DiagramInput } from "@/lib/plays/diagram-store";

function refresh(teamId: string) {
  revalidatePath(`/teams/${teamId}/plays`, "page");
  revalidatePath(`/teams/${teamId}/plays/drills`, "page");
  revalidatePath(`/teams/${teamId}/plays/designer`, "page");
  revalidatePath(`/teams/${teamId}/practice`, "layout");
}

export async function saveDiagramAction(teamId: string, id: string | null, input: DiagramInput): Promise<{ error: string | null; id: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in.", id: null };
  const res = await saveDiagram(supabase.schema("hoops"), teamId, id, input, user.id);
  if (!res.error) refresh(teamId);
  return res;
}

export async function deleteDiagramAction(teamId: string, id: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteDiagram(supabase.schema("hoops"), teamId, id);
  if (!res.error) refresh(teamId);
  return res;
}
