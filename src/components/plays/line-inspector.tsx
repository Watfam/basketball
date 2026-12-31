"use client";

import { LINE_COLOR_HEX } from "@/components/plays/play-court";
import { haptic } from "@/lib/haptics";
import { distance, type Point } from "@/lib/plays/geometry";
import { NEAR } from "@/lib/plays/frames";
import { DEFENSE_LINE_TYPES, LINE_TYPE_NAME } from "@/lib/plays/marks";
import { effectiveStep, isTimed, stepsOf, type Lag } from "@/lib/plays/sequence";
import type { DrawnLine, Frame, LineType } from "@/lib/plays/types";

const OFFENSE_TYPES: LineType[] = ["cut", "dribble", "pass", "screen", "handoff", "shot"];

/**
 * Which step boundary a line's start actually ties to — a line never records this itself (that's the
 * whole source of the arrival/departure confusion), so it's read off the geometry: starting where
 * someone stands RIGHT NOW is the ordinary case, drawn on the step you're leaving, bound for the next
 * one; starting where they stood last step, instead, means this line was added after the fact to show
 * how they got here. Offense-only and intentionally simple — a hint for a coach reading the inspector,
 * not a validator.
 */
function lineBoundary(line: DrawnLine, prevStep: Frame | undefined, frame: Frame, nextStep: Frame | undefined): "departure" | "arrival" | "detached" {
  const near = (offense: Frame["offense"], p: Point) => offense.some((o) => distance(o.pos, p) <= NEAR);
  const start = line.points[0];
  if (nextStep && near(frame.offense, start)) return "departure";
  if (prevStep && near(prevStep.offense, start)) return "arrival";
  return "detached";
}

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic("tap");
        onClick();
      }}
      aria-pressed={active}
      aria-label={label}
      className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full border px-2.5 text-[11px] font-extrabold transition-colors ${
        active ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-mute hover:text-foreground-dim"
      }`}
    >
      {children}
    </button>
  );
}

/** Everything a coach can change about one line after it is drawn: what it is, when it plays, and its shape. */
export function LineInspector({
  line,
  lines,
  prevStep,
  frame,
  nextStep,
  stepNumber,
  onType,
  onStep,
  onLag,
  onStraighten,
  onDelete,
  onClose,
}: {
  line: DrawnLine;
  lines: DrawnLine[];
  /** The step before and after this one, and this step's own 1-based number — enough to say in plain language which boundary this line's start is actually tied to. All optional: the hint just doesn't show without them. */
  prevStep?: Frame;
  frame?: Frame;
  nextStep?: Frame;
  stepNumber?: number;
  onType: (type: LineType) => void;
  onStep: (step: number | "new") => void;
  onLag: (lag: 0 | Lag) => void;
  onStraighten: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const types = line.color === "defense" ? DEFENSE_LINE_TYPES : OFFENSE_TYPES;
  const list = types.includes(line.type) ? types : [line.type, ...types];
  const timed = isTimed(line);
  const steps = stepsOf(lines);
  const step = effectiveStep(lines, line);
  const top = Math.max(1, ...steps);
  const lag = line.lag ?? 0;
  const boundary = frame && stepNumber ? lineBoundary(line, prevStep, frame, nextStep) : "detached";

  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-line bg-raised px-3 py-2">
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-foreground-dim">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: LINE_COLOR_HEX[line.color] }} />
        {LINE_TYPE_NAME[line.type]}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5">
        {boundary !== "detached" && (
          <span className="shrink-0 whitespace-nowrap text-[11px] text-foreground-mute">
            {boundary === "arrival" ? `Already happened — arriving at Step ${stepNumber}.` : `Happens on the way to Step ${(stepNumber ?? 0) + 1}.`}
          </span>
        )}
        <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Type</span>
        {list.map((t) => (
          <Chip key={t} active={line.type === t} onClick={() => onType(t)}>
            {LINE_TYPE_NAME[t]}
          </Chip>
        ))}
        {timed && (
          <>
            <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
            <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Step</span>
            {Array.from({ length: top }, (_, i) => i + 1).map((n) => (
              <Chip key={n} active={step === n} onClick={() => onStep(n)} label={`Play on step ${n}`}>
                {n}
              </Chip>
            ))}
            <Chip active={false} onClick={() => onStep("new")}>
              + New step
            </Chip>
            <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
            <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Starts</span>
            <Chip active={lag === 0} onClick={() => onLag(0)}>
              With the step
            </Chip>
            <Chip active={lag === 0.25} onClick={() => onLag(0.25)}>
              ¼ in
            </Chip>
            <Chip active={lag === 0.5} onClick={() => onLag(0.5)}>
              ½ in
            </Chip>
          </>
        )}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {line.points.length > 2 && (
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              onStraighten();
            }}
            className="rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
          >
            Straighten
          </button>
        )}
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete this line"
          className="flex h-8 w-8 items-center justify-center rounded-full text-foreground-mute hover:text-danger"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="M19 6l-1 14H6L5 6" />
          </svg>
        </button>
        <button type="button" onClick={onClose} aria-label="Done with this line" className="flex h-8 w-8 items-center justify-center rounded-full text-foreground-mute hover:text-foreground">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Shown when several lines are picked: set how they run relative to each other. */
export function PickBar({ count, onTogether, onOrder, onClear }: { count: number; onTogether: () => void; onOrder: () => void; onClear: () => void }) {
  const ready = count >= 2;
  const btn = "rounded-full border border-line-strong px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide disabled:opacity-35";
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-line bg-raised px-3 py-2">
      <span className="text-xs font-bold text-foreground-dim">{count === 0 ? "Tap lines to pick them" : `${count} picked`}</span>
      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" disabled={!ready} onClick={onTogether} className={`${btn} text-foreground-dim enabled:hover:border-accent enabled:hover:text-accent`}>
          Run together
        </button>
        <button type="button" disabled={!ready} onClick={onOrder} className={`${btn} text-foreground-dim enabled:hover:border-accent enabled:hover:text-accent`}>
          In the order I tapped
        </button>
        <button type="button" onClick={onClear} className={`${btn} text-foreground-mute`}>
          Clear
        </button>
      </div>
    </div>
  );
}
