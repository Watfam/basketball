"use server";

/** Inviting another coach onto a team, and joining one from an invite link. */

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const newCode = () => randomBytes(18).toString("base64url");

export async function createCoachInvite(teamId: string): Promise<{ error: string | null; code?: string }> {
  if (!teamId) return { error: "Missing team." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const code = newCode();
  const { error } = await supabase.schema("hoops").from("team_invites").insert({ team_id: teamId, code });
  if (error) return { error: error.message };
  revalidatePath(`/teams/${teamId}`);
  return { error: null, code };
}

export async function revokeCoachInvite(inviteId: string, teamId: string): Promise<{ error: string | null }> {
  if (!inviteId) return { error: "Missing invite." };
  const supabase = await createClient();
  const { error } = await supabase
    .schema("hoops")
    .from("team_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .is("used_at", null);
  if (error) return { error: error.message };
  revalidatePath(`/teams/${teamId}`);
  return { error: null };
}

export async function joinTeamWithCode(code: string): Promise<{ error: string | null; teamId?: string }> {
  if (!code) return { error: "Missing invite code." };
  const supabase = await createClient();
  const { data, error } = await supabase.schema("hoops").rpc("redeem_team_invite", { invite_code: code });
  if (error) return { error: error.message };
  revalidatePath("/");
  revalidatePath("/coach");
  return { error: null, teamId: data as string };
}
