"use client";

import { useState } from "react";
import { PlayCourt } from "@/components/plays/play-court";
import { PlayerLabelsProvider } from "@/components/plays/player-labels";
import { computeContentBounds, HALF_COURT_REGION } from "@/lib/plays/bounds";
import { equipmentSummary } from "@/lib/plays/board";
import type { CourtSize } from "@/lib/plays/diagram-store";
import type { Frame } from "@/lib/plays/types";
import { haptic } from "@/lib/haptics";

export type DrillPicture = { name: string; court: CourtSize; frames: Frame[]; keys: string[] };

/** A drill's picture inside a screen that is not the designer: step through it, see what to set up, read the coaching points. */
export function DiagramPeek({ teamId, picture }: { teamId: string; picture: DrillPicture }) {
  const [step, setStep] = useState(0);
  const last = picture.frames.length - 1;
  const region = picture.court === "half" ? HALF_COURT_REGION : computeContentBounds(picture.frames);
  const needs = equipmentSummary(picture.frames);

  return (
    <PlayerLabelsProvider teamId={teamId}>
      <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="relative aspect-square w-full">
          <PlayCourt
            frame={picture.frames[step]}
            tool="move"
            dragging={null}
            onTapPlayer={() => {}}
            onMovePlayer={() => {}}
            onDragStateChange={() => {}}
            onAddLine={() => {}}
            onEraseLine={() => {}}
            interactive={false}
            region={region}
          />
        </div>
        <div className="space-y-2 border-t border-line p-3">
          {last > 0 && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={step === 0}
                onClick={() => {
                  haptic("tap");
                  setStep((s) => Math.max(0, s - 1));
                }}
                className="min-h-10 rounded-lg border border-line bg-raised px-4 text-xs font-extrabold uppercase tracking-wide text-foreground-dim disabled:opacity-30"
              >
                Back
              </button>
              <span className="text-xs font-bold text-foreground-mute">
                Step {step + 1} of {last + 1}
              </span>
              <button
                type="button"
                disabled={step === last}
                onClick={() => {
                  haptic("tap");
                  setStep((s) => Math.min(last, s + 1));
                }}
                className="min-h-10 rounded-lg border border-line bg-raised px-4 text-xs font-extrabold uppercase tracking-wide text-foreground-dim disabled:opacity-30"
              >
                Next step
              </button>
            </div>
          )}
          {needs && <p className="text-[11px] font-bold text-foreground-mute">Set up: {needs}</p>}
          {picture.keys.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-foreground-dim">
              {picture.keys.map((k, i) => (
                <li key={i}>{k}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </PlayerLabelsProvider>
  );
}
