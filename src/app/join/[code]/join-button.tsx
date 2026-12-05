"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { joinTeamWithCode } from "@/app/actions/invites";
import { Button } from "@/components/ui/button";

export function JoinButton({ code }: { code: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function join() {
    setError(null);
    startTransition(async () => {
      const res = await joinTeamWithCode(code);
      if (res.error || !res.teamId) {
        setError(res.error ?? "Could not join.");
        return;
      }
      router.push(`/teams/${res.teamId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <Button size="lg" block onClick={join} disabled={pending}>
        {pending ? "Joining…" : "Join the team"}
      </Button>
      {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
    </div>
  );
}
