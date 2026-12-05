"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { joinTeamWithCode } from "@/app/actions/invites";
import { Button } from "@/components/ui/button";

export function GuestButton({ code }: { code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInAnonymously();
    if (signInError) {
      setBusy(false);
      setError(
        signInError.message.toLowerCase().includes("anonymous")
          ? "Guest access is not turned on yet. Ask the head coach."
          : signInError.message,
      );
      return;
    }
    const res = await joinTeamWithCode(code);
    if (res.error || !res.teamId) {
      setBusy(false);
      setError(res.error ?? "Could not join.");
      return;
    }
    router.push(`/teams/${res.teamId}`);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <Button size="lg" block onClick={go} disabled={busy}>
        {busy ? "Joining…" : "Continue as guest coach"}
      </Button>
      {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
    </div>
  );
}
