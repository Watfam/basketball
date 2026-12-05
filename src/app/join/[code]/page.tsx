import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BrandLockup } from "@/components/brand";
import { SignOutButton } from "@/components/sign-out-button";
import { JoinButton } from "./join-button";

export const metadata = { title: "Join a team" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);

  const { data: teamName } = await supabase.schema("hoops").rpc("peek_team_invite", { invite_code: code });

  return (
    <div className="court-glow flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-5 rounded-3xl border border-line bg-surface p-8">
        <BrandLockup size={44} />
        {teamName ? (
          <>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">You are invited</p>
              <h1 className="mt-1 font-display text-3xl uppercase leading-none tracking-wide text-foreground">{teamName as string}</h1>
              <p className="mt-3 text-sm text-foreground-dim">
                Join as a coach and you will see the team&rsquo;s plays, practice plans, games, stats and scouting. You are signed in as {user.email}.
              </p>
            </div>
            <JoinButton code={code} />
          </>
        ) : (
          <div className="space-y-3">
            <h1 className="font-display text-2xl uppercase leading-none tracking-wide text-foreground">This link has been used or expired</h1>
            <p className="text-sm text-foreground-dim">Ask the head coach to make you a new invite link. Each one works once.</p>
            <Link href="/" className="text-sm font-bold text-accent underline">Go to the app</Link>
          </div>
        )}
        <div className="-mb-2 flex justify-end">
          <SignOutButton />
        </div>
      </div>
    </div>
  );
}
