"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { deleteGameLogAction } from "@/app/actions/stats";

export function DeleteGame({ teamId, id }: { teamId: string; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <ConfirmDelete
        label="Remove this game log"
        question="Remove this game log? The stats and shots from it disappear. You can import the file again."
        busy={pending}
        onConfirm={() =>
          start(async () => {
            const res = await deleteGameLogAction(teamId, id);
            if (res.error) setError(res.error);
            else router.replace(`/teams/${teamId}/stats`);
          })
        }
      />
      {error && <p className="text-xs font-semibold text-danger">{error}</p>}
    </div>
  );
}
