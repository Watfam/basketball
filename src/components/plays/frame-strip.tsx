"use client";

import { useEffect, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { usePlayerLabels } from "@/components/plays/player-labels";
import { Sheet } from "@/components/ui/sheet";
import { captionFrame } from "@/lib/plays/caption";
import { FORMATIONS, type Formation } from "@/lib/plays/formations";
import type { Frame } from "@/lib/plays/types";

export function FrameStrip({
  frames,
  activeIndex,
  onSelect,
  onAddFrame,
  onDuplicateFrame,
  onDeleteFrame,
  onMoveFrame,
  onInsertFormation,
  onPlay,
  onNoteChange,
}: {
  frames: Frame[];
  activeIndex: number;
  onSelect: (i: number) => void;
  onAddFrame: () => void;
  onDuplicateFrame: (i: number) => void;
  onDeleteFrame: (i: number) => void;
  onMoveFrame: (from: number, to: number) => void;
  onInsertFormation: (formation: Formation) => void;
  onPlay: () => void;
  onNoteChange: (note: string) => void;
}) {
  const active = frames[activeIndex];
  const { say } = usePlayerLabels();
  const suggestion = active ? say(captionFrame(active, frames[activeIndex - 1], frames[activeIndex + 1])) : "";
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [menuOpener, setMenuOpener] = useState<HTMLElement | null>(null);
  const [formationsOpen, setFormationsOpen] = useState(false);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const press = useRef<{ from: number; timer: ReturnType<typeof setTimeout> | null; x: number; live: boolean; target: number } | null>(null);
  const swallowClick = useRef(false);
  const stopScroll = useRef((e: TouchEvent) => e.preventDefault());
  const [drag, setDrag] = useState<{ from: number; target: number } | null>(null);

  const targetAt = (x: number, fallback: number) => {
    const rects = chipRefs.current.map((el) => el?.getBoundingClientRect());
    let best = fallback;
    let bestD = Infinity;
    rects.forEach((r, i) => {
      if (!r) return;
      const d = Math.abs(x - (r.left + r.width / 2));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  /** Press and hold a step, then slide it along the rail to a new place. A plain tap still just selects it. */
  const onChipDown = (e: React.PointerEvent<HTMLButtonElement>, i: number) => {
    if (frames.length < 2) return;
    const el = e.currentTarget;
    const pointerId = e.pointerId;
    const timer = setTimeout(() => {
      if (!press.current) return;
      press.current.live = true;
      swallowClick.current = true;
      haptic("tap");
      window.addEventListener("touchmove", stopScroll.current, { passive: false });
      try {
        el.setPointerCapture(pointerId);
      } catch {
        // Capture only keeps the drag alive off the chip; not essential.
      }
      setDrag({ from: i, target: i });
    }, 280);
    press.current = { from: i, timer, x: e.clientX, live: false, target: i };
  };
  const onChipMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p) return;
    if (!p.live) {
      if (Math.abs(e.clientX - p.x) > 8 && p.timer) {
        clearTimeout(p.timer);
        press.current = null;
      }
      return;
    }
    const target = targetAt(e.clientX, p.from);
    if (target !== p.target) {
      p.target = target;
      setDrag({ from: p.from, target });
    }
  };
  const onChipUp = () => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    window.removeEventListener("touchmove", stopScroll.current);
    if (p.live) {
      setDrag(null);
      if (p.target !== p.from) onMoveFrame(p.from, p.target);
    }
  };

  // Keeps the active step reachable without hunting for it — a play with many steps scrolls the rail
  // past where you'd expect otherwise, especially right after Add/Duplicate picks a new far-right step.
  useEffect(() => {
    chipRefs.current[activeIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeIndex]);

  return (
    <div className="relative shrink-0 border-t border-line bg-background/95 px-3 pt-2 backdrop-blur">
      <div className="mb-2 flex items-center gap-2">
        <input
          value={active?.note ?? ""}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="Coaching note for this frame…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
        />
        {suggestion && suggestion !== active?.note && (
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              onNoteChange(suggestion);
            }}
            title={suggestion}
            className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
          >
            Write it
          </button>
        )}
      </div>
      <div className="flex items-center gap-1.5 pb-2">
        {/* Only the growing list of steps scrolls — Add, Formations and Play stay put so they're
            always reachable without scrolling all the way across a long play. */}
        <div className="rail flex flex-1 gap-1.5 overflow-x-auto py-0.5">
          {frames.map((_, i) => (
            <div key={i} className="relative shrink-0">
              <button
                ref={(el) => {
                  chipRefs.current[i] = el;
                }}
                type="button"
                onPointerDown={(e) => onChipDown(e, i)}
                onPointerMove={onChipMove}
                onPointerUp={onChipUp}
                onPointerCancel={onChipUp}
                onClick={() => {
                  if (swallowClick.current) {
                    swallowClick.current = false;
                    return;
                  }
                  haptic("tap");
                  onSelect(i);
                  setMenuFor(null);
                }}
                aria-current={i === activeIndex ? "true" : undefined}
                className={`flex h-11 w-11 touch-pan-x select-none items-center justify-center rounded-lg border text-sm font-extrabold transition-transform ${
                  drag?.from === i ? "scale-110 border-accent bg-accent/20 text-accent shadow-md" : i === activeIndex ? "border-accent bg-accent/10 text-accent" : "border-line bg-surface text-foreground-dim"
                } ${drag && drag.target === i && drag.from !== i ? "ring-2 ring-accent/50" : ""}`}
              >
                {i + 1}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  haptic("tap");
                  setFormationsOpen(false);
                  setMenuOpener(e.currentTarget);
                  setMenuFor((m) => (m === i ? null : i));
                }}
                aria-label={`Step ${i + 1} options`}
                className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-line-strong bg-surface text-[9px] leading-none text-foreground-mute"
              >
                ⋯
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            onAddFrame();
          }}
          aria-label="Add frame"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-line-strong text-lg font-extrabold text-foreground-mute"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setMenuFor(null);
            setFormationsOpen((o) => !o);
          }}
          aria-label="Insert formation"
          title="Insert formation"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-line-strong text-foreground-mute"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <circle cx="6" cy="18" r="2" />
            <circle cx="12" cy="7" r="2" />
            <circle cx="18" cy="18" r="2" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            onPlay();
          }}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-extrabold uppercase tracking-wide text-on-accent"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M6 4 20 12 6 20Z" /></svg>
          Play
        </button>
      </div>

      {/* A portal-rendered sheet, not an absolute popover: the frame strip sits inside a scrolling side
          panel on a tablet (play-designer's `wide:overflow-y-auto` column), which clips anything
          positioned relative to it that pokes outside — exactly where a popover opening upward would
          need to go. The sheet escapes that by rendering straight onto the page, like Checks and Say. */}
      {menuFor !== null && (
        <Sheet title={`Step ${menuFor + 1}`} onClose={() => setMenuFor(null)} opener={menuOpener} done={false}>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                onDuplicateFrame(menuFor);
                setMenuFor(null);
              }}
              className="flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-3 text-left text-sm font-bold text-foreground hover:border-line-strong"
            >
              Duplicate
            </button>
            <button
              type="button"
              disabled={menuFor === 0}
              onClick={() => {
                haptic("tap");
                onMoveFrame(menuFor, menuFor - 1);
                setMenuFor(null);
              }}
              className="flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-3 text-left text-sm font-bold text-foreground hover:border-line-strong disabled:opacity-40"
            >
              Move earlier
            </button>
            <button
              type="button"
              disabled={menuFor >= frames.length - 1}
              onClick={() => {
                haptic("tap");
                onMoveFrame(menuFor, menuFor + 1);
                setMenuFor(null);
              }}
              className="flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-3 text-left text-sm font-bold text-foreground hover:border-line-strong disabled:opacity-40"
            >
              Move later
            </button>
            <button
              type="button"
              disabled={frames.length <= 1}
              onClick={() => {
                haptic("tap");
                onDeleteFrame(menuFor);
                setMenuFor(null);
              }}
              className="flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-3 text-left text-sm font-bold text-danger hover:border-danger disabled:opacity-40"
            >
              Delete
            </button>
          </div>
        </Sheet>
      )}

      {formationsOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setFormationsOpen(false)} />
          <div className="absolute bottom-full right-3 z-20 mb-2 max-h-[60vh] w-48 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg">
            <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Offense</p>
            {FORMATIONS.filter((f) => f.category === "offense").map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  haptic("tap");
                  onInsertFormation(f);
                  setFormationsOpen(false);
                }}
                className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs font-bold text-foreground hover:bg-raised"
              >
                {f.name}
              </button>
            ))}
            <p className="px-2.5 pb-1 pt-2 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Defense</p>
            {FORMATIONS.filter((f) => f.category === "defense").map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  haptic("tap");
                  onInsertFormation(f);
                  setFormationsOpen(false);
                }}
                className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs font-bold text-foreground hover:bg-raised"
              >
                {f.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
