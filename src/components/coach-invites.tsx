"use client";

import { useState, useTransition } from "react";
import { createCoachInvite, removeCoach, revokeCoachInvite, type InviteKind } from "@/app/actions/invites";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";

export type OpenInvite = { id: string; code: string; expires_at: string; kind: InviteKind; label: string | null };
export type JoinedCoach = { userId: string; kind: InviteKind; label: string | null; joinedAt: string };

const linkFor = (code: string) => `${window.location.origin}/join/${code}`;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const KINDS: Record<InviteKind, { title: string; blurb: string; button: string }> = {
  guest: {
    title: "Guest link",
    blurb:
      "No email or password. They tap the link and they are in, on that one phone or browser. If they clear their browser data or switch devices, send a new link.",
    button: "Make a guest link",
  },
  account: {
    title: "Account invite",
    blurb: "They create their own login, so they can get in from any phone or computer and stay signed in.",
    button: "Make an account invite",
  },
};

function LinkButtons({ code }: { code: string }) {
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

function InviteKindCard({ teamId, kind, invites }: { teamId: string; kind: InviteKind; invites: OpenInvite[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const copy = KINDS[kind];

  function make() {
    setError(null);
    startTransition(async () => {
      const res = await createCoachInvite(teamId, kind, label);
      if (res.error) setError(res.error);
      else setLabel("");
    });
  }

  function revoke(id: string) {
    startTransition(async () => {
      const res = await revokeCoachInvite(id, teamId);
      if (res.error) setError(res.error);
    });
  }

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-foreground">{copy.title}</h3>
        <p className="mt-1 text-sm text-foreground-dim">{copy.blurb}</p>
      </div>

      {invites.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {invites.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-foreground">{inv.label || "Waiting to be used"}</p>
                <p className="text-[11px] text-foreground-mute">Expires {day(inv.expires_at)}</p>
              </div>
              <div className="flex items-center gap-2">
                <LinkButtons code={inv.code} />
                <Button size="sm" variant="ghost" onClick={() => revoke(inv.id)} disabled={pending}>
                  Cancel
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Who is it for? (optional)"
          aria-label={`Who the ${copy.title.toLowerCase()} is for`}
          maxLength={60}
          className="min-w-0 flex-1"
        />
        <Button size="md" onClick={make} disabled={pending}>
          {pending ? "Working…" : copy.button}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs font-bold text-danger">{error}</p>}
      <p className="text-[11px] text-foreground-mute">Each link works once and expires after 14 days.</p>
    </Card>
  );
}

function JoinedList({ teamId, coaches }: { teamId: string; coaches: JoinedCoach[] }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function remove(userId: string) {
    setError(null);
    startTransition(async () => {
      const res = await removeCoach(teamId, userId);
      if (res.error) setError(res.error);
      setConfirming(null);
    });
  }

  return (
    <Card className="p-4">
      <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-foreground">On your staff</h3>
      <ul className="mt-2 divide-y divide-line">
        {coaches.map((c) => (
          <li key={c.userId} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">{c.label || (c.kind === "guest" ? "Guest coach" : "Assistant coach")}</p>
              <p className="text-[11px] text-foreground-mute">
                {c.kind === "guest" ? "Guest, no account" : "Has an account"} · joined {day(c.joinedAt)}
              </p>
            </div>
            {confirming === c.userId ? (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="danger" onClick={() => remove(c.userId)} disabled={pending}>
                  Remove
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={pending}>
                  Keep
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirming(c.userId)}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-xs font-bold text-danger">{error}</p>}
    </Card>
  );
}

export function CoachInvites({ teamId, invites, coaches }: { teamId: string; invites: OpenInvite[]; coaches: JoinedCoach[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-xl uppercase leading-none tracking-wide text-foreground">Coaching staff</h2>
        <p className="mt-1.5 text-sm text-foreground-dim">
          Another coach sees everything on this team: plays, practices, games, stats and scouting. Only you can edit the team, the roster or invite people.
        </p>
      </div>
      {coaches.length > 0 && <JoinedList teamId={teamId} coaches={coaches} />}
      <InviteKindCard teamId={teamId} kind="guest" invites={invites.filter((i) => i.kind === "guest")} />
      <InviteKindCard teamId={teamId} kind="account" invites={invites.filter((i) => i.kind === "account")} />
    </section>
  );
}
