"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteGameLog, parseUpload, saveGameLog, type ImportInput } from "@/lib/stats/store";

const MAX_CSV = 2_000_000;

export interface ImportResult {
  error?: string;
  id?: string;
  linked?: boolean;
  duplicate?: boolean;
}

/** Saves an EasyStats export for a team. Row-level security keeps this to the team's coaches. */
export async function importGameAction(teamId: string, input: ImportInput): Promise<ImportResult> {
  if (!teamId) return { error: "Missing team." };
  if (!input.pbpCsv || input.pbpCsv.length > MAX_CSV || (input.boxCsv?.length ?? 0) > MAX_CSV) return { error: "That file is empty or too large." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const parsed = parseUpload(input);
  if (!parsed.ok) return { error: parsed.error };

  const res = await saveGameLog(supabase.schema("hoops"), teamId, parsed, input.location ?? null);
  if (res.error) return { error: res.error };

  revalidatePath(`/teams/${teamId}/stats`, "layout");
  revalidatePath(`/teams/${teamId}/games`);
  return { id: res.id, linked: res.linked, duplicate: res.duplicate };
}

export async function deleteGameLogAction(teamId: string, id: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const res = await deleteGameLog(supabase.schema("hoops"), teamId, id);
  if (!res.error) revalidatePath(`/teams/${teamId}/stats`, "layout");
  return res;
}
