import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PlayerBottomNav } from "@/components/player-bottom-nav";
import { RememberProfile } from "@/components/remember-profile";

/**
 * Every player screen: the bottom bar, and opening any of them makes this
 * player the active profile on the phone (see src/lib/profile.ts).
 */
export default async function PlayerLayout({ children, params }: LayoutProps<"/players/[playerId]">) {
  const { playerId } = await params;

  // A player's training area belongs to the household that owns the profile. A coach on the player's
  // team can read the profile row, but not the household, so this keeps coaches out of it.
  const supabase = await createClient();
  const hoops = supabase.schema("hoops");
  const [{ data: { user } }, { data: player }] = await Promise.all([
    supabase.auth.getUser(),
    hoops.from("players").select("household_id, linked_user_id").eq("id", playerId).maybeSingle(),
  ]);
  if (!player) notFound();
  if (!user || player.linked_user_id !== user.id) {
    const { data: household } = await hoops.from("households").select("id").eq("id", player.household_id).maybeSingle();
    if (!household) notFound();
  }

  return (
    <div className="flex min-h-[100dvh] flex-1 flex-col">
      <RememberProfile profile={{ kind: "player", playerId }} />
      {children}
      <PlayerBottomNav playerId={playerId} />
    </div>
  );
}
