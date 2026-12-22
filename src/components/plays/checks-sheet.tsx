"use client";

import { Sheet, useSheetClose } from "@/components/ui/sheet";
import { haptic } from "@/lib/haptics";
import type { PlayIssue } from "@/lib/plays/checks";

function Issues({ issues, onGo }: { issues: PlayIssue[]; onGo: (step: number) => void }) {
  const close = useSheetClose();
  if (!issues.length) {
    return <p className="text-sm text-foreground-dim">Nothing to flag. Everyone is on the floor, every pass lands on a teammate and every screen reaches a defender.</p>;
  }
  return (
    <ul className="space-y-2">
      {issues.map((issue, i) => (
        <li key={`${issue.code}-${i}`}>
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              onGo(issue.step);
              close();
            }}
            className="flex w-full items-start gap-3 rounded-xl border border-line bg-raised px-3 py-2.5 text-left hover:border-accent"
          >
            <span
              className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${issue.severity === "warn" ? "bg-accent text-white" : "border border-line-strong text-foreground-dim"}`}
            >
              {issue.severity === "warn" ? "Fix" : "Look"}
            </span>
            <span className="text-sm text-foreground">{issue.message}</span>
          </button>
        </li>
      ))}
      <li className="pt-1 text-xs text-foreground-mute">Tap one to jump to that step. Checks never change the play.</li>
    </ul>
  );
}

export function ChecksSheet({ issues, onGo, onClose, opener }: { issues: PlayIssue[]; onGo: (step: number) => void; onClose: () => void; opener: HTMLElement | null }) {
  return (
    <Sheet title="Play checks" onClose={onClose} opener={opener}>
      <Issues issues={issues} onGo={onGo} />
    </Sheet>
  );
}
