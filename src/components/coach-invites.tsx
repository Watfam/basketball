"use client";

import { useState, useTransition } from "react";
import { createCoachInvite, revokeCoachInvite } from "@/app/actions/invites";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export type OpenInvite = { id: string; code: string; expires_at: string };

const linkFor = (code: string) => `${window.location.origin}/join/${code}`;

function InviteLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy() {
    try {
      await navigator.clipboard.writeText(linkFor(code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", linkFor(code));
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Join my team on Hardwood Lab", url: linkFor(code) });
    } catch {
      /* closed the share sheet */
    }
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" onClick={copy}>
        {copied ? "Copied" : "Copy link"}
      </Button>
      {canShare && (
        <Button size="sm" variant="secondary" onClick={share}>
          Share
        </Button>
      )}
    </div>
  );
}

export function CoachInvites({ teamId, coachCount, invites }: { teamId: string; coachCount: number; invites: OpenInvite[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function make() {
    setError(null);
    startTransition(async () => {
      const res = await createCoachInvite(teamId);
      if (res.error) setError(res.error);
    });
  }

  function revoke(id: string) {
    startTransition(async () => {
      const res = await revokeCoachInvite(id, teamId);
      if (res.error) setError(res.error);
    });
  }

  return (
    <section>
      <h2 className="mb-2.5 font-display text-xl uppercase leading-none tracking-wide text-foreground">Coaching staff</h2>
      <Card className="space-y-3 p-4">
        <p className="text-sm text-foreground-dim">
          {coachCount === 0
            ? "It is just you right now."
            : `${coachCount} other ${coachCount === 1 ? "coach has" : "coaches have"} joined.`}{" "}
          Make an invite link and send it to another coach. They sign up (or sign in), open it, and see everything on this team: plays, practices, games, stats and scouting. Only you can edit the team, the roster or invite people.
        </p>

        {invites.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {invites.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">Waiting to be used</p>
                  <p className="text-[11px] text-foreground-mute">Expires {new Date(inv.expires_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>
                </div>
                <div className="flex items-center gap-2">
                  <InviteLink code={inv.code} />
                  <Button size="sm" variant="ghost" onClick={() => revoke(inv.id)} disabled={pending}>
                    Cancel
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {error && <p role="alert" className="text-xs font-bold text-danger">{error}</p>}

        <Button size="md" onClick={make} disabled={pending}>
          {pending ? "Working…" : invites.length > 0 ? "Make another link" : "Invite a coach"}
        </Button>
        <p className="text-[11px] text-foreground-mute">Each link works once and expires after 14 days.</p>
      </Card>
    </section>
  );
}
