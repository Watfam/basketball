import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BrandLockup } from "@/components/brand";
import { SignOutButton } from "@/components/sign-out-button";
import { ButtonLink } from "@/components/ui/button";
import { JoinButton } from "./join-button";
import { GuestButton } from "./guest-button";

export const metadata = { title: "Join a team" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: info } = await supabase.schema("hoops").rpc("team_invite_info", { invite_code: code });
  const invite = (info as { team_name: string; kind: "account" | "guest" }[] | null)?.[0] ?? null;
  if (!invite && user) {
    // A coach who is already on the team and taps the link again goes straight in.
    const { data: teamId } = await supabase.schema("hoops").rpc("redeem_team_invite", { invite_code: code });
    if (typeof teamId === "string") redirect(`/teams/${teamId}`);
  }
  const next = encodeURIComponent(`/join/${code}`);
  const guestSession = Boolean(user?.is_anonymous);

  return (
    <div className="court-glow flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-5 rounded-3xl border border-line bg-surface p-8">
        <BrandLockup size={44} />
        {invite ? (
          <>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">You are invited</p>
              <h1 className="mt-1 font-display text-3xl uppercase leading-none tracking-wide text-foreground">{invite.team_name}</h1>
              <p className="mt-3 text-sm text-foreground-dim">
                Join as a coach and you will see the team&rsquo;s plays, practice plans, games, stats and scouting.
                {user && !guestSession ? ` You are signed in as ${user.email}.` : ""}
              </p>
            </div>

            {user && (invite.kind === "guest" || !guestSession) ? (
              <JoinButton code={code} />
            ) : invite.kind === "guest" ? (
              <div className="space-y-3">
                <GuestButton code={code} />
                <p className="text-xs text-foreground-mute">
                  No email or password. You stay signed in on this phone or browser only.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-foreground-dim">
                  {guestSession ? "This invite needs a real account, not a guest session. " : ""}
                  Create an account, or sign in if you have one. You will come right back here.
                </p>
                <ButtonLink href={`/login?next=${next}`} size="lg" block>
                  Create an account or sign in
                </ButtonLink>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <h1 className="font-display text-2xl uppercase leading-none tracking-wide text-foreground">This link has been used or expired</h1>
            <p className="text-sm text-foreground-dim">Ask the head coach to make you a new invite link. Each one works once.</p>
            <Link href="/" className="text-sm font-bold text-accent underline">Go to the app</Link>
          </div>
        )}
        {user && (
          <div className="-mb-2 flex justify-end">
            <SignOutButton />
          </div>
        )}
      </div>
    </div>
  );
}
