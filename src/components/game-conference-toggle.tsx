"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setGameConference } from "@/app/actions";
import { haptic } from "@/lib/haptics";

export function GameConferenceToggle({ teamId, gameId, initial }: { teamId: string; gameId: string; initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    haptic("tap");
    setOn(next);
    setError(null);
    startTransition(async () => {
      const result = await setGameConference(gameId, teamId, next);
      if (result?.error) {
        setOn(!next);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mb-5">
      <label className="flex min-h-11 items-center gap-2.5 text-sm text-foreground-dim">
        <input type="checkbox" checked={on} disabled={pending} onChange={(e) => change(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
        ACSC conference game
      </label>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
