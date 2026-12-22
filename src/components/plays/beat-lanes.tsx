"use client";

import { useRef, useState } from "react";
import { usePlayerLabels } from "@/components/plays/player-labels";
import { LINE_COLOR_HEX } from "@/components/plays/play-court";
import { haptic } from "@/lib/haptics";
import { BAR_LENGTH, laneRows, laneSpan, slotFromUnits, type LaneKey } from "@/lib/plays/lanes";
import { LINE_TYPE_NAME } from "@/lib/plays/marks";
import type { Lag } from "@/lib/plays/sequence";
import type { Frame } from "@/lib/plays/types";

const LABEL_W = 44;
const ROW_H = 30;

/** One row per player, time left to right. Drag a bar to change when that move starts; tap it to open its details. */
export function BeatLanes({
  frame,
  prev,
  next,
  selectedLineId,
  onSelect,
  onMove,
  onClose,
}: {
  frame: Frame;
  prev?: Frame;
  next?: Frame;
  selectedLineId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, step: number | "new", lag: 0 | Lag) => void;
  onClose: () => void;
}) {
  const { say } = usePlayerLabels();
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; grab: number; startX: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ id: string; start: number } | null>(null);

  const rows = laneRows(frame, prev, next);
  const span = laneSpan(frame);
  const steps = Math.ceil(span);
  const name = (k: LaneKey) => (k === "ball" ? "Ball" : k === "other" ? "Other" : k.startsWith("O") ? say(k) : k);

  const unitsAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect();
    return r && r.width > 0 ? ((clientX - r.left) / r.width) * span : 0;
  };

  function down(e: React.PointerEvent, id: string, start: number) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, grab: unitsAt(e.clientX) - start, startX: e.clientX, moved: false };
    onSelect(id);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 4) return;
    d.moved = true;
    setLive({ id: d.id, start: Math.max(0, Math.min(span - BAR_LENGTH, unitsAt(e.clientX) - d.grab)) });
  }

  function up() {
    const d = drag.current;
    drag.current = null;
    const at = live;
    setLive(null);
    if (!d || !d.moved || !at) return;
    const { step, lag } = slotFromUnits(at.start, frame.lines);
    haptic("tap");
    onMove(d.id, step, lag);
  }

  if (rows.length === 0) {
    return (
      <div className="flex shrink-0 items-center gap-2 border-t border-line bg-raised px-3 py-2 text-xs text-foreground-mute">
        Draw a cut, pass or screen and it shows up here as a bar.
        <button type="button" onClick={onClose} className="ml-auto rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide">
          Hide
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-line bg-raised px-3 py-2">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Timing</span>
        <span className="text-[11px] text-foreground-mute">Drag a bar earlier or later</span>
        <button type="button" onClick={onClose} className="ml-auto rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute hover:text-foreground">
          Hide
        </button>
      </div>
      <div className="flex">
        <div style={{ width: LABEL_W }} className="shrink-0">
          <div style={{ height: 16 }} />
          {rows.map((r) => (
            <div key={r.key} style={{ height: ROW_H * r.tracks }} className="flex items-center text-[11px] font-extrabold text-foreground-dim">
              {name(r.key)}
            </div>
          ))}
        </div>
        <div ref={trackRef} className="relative min-w-0 flex-1 select-none" style={{ touchAction: "none" }}>
          <div className="relative" style={{ height: 16 }}>
            {Array.from({ length: steps }, (_, i) => (
              <span key={i} className="absolute text-[9px] font-extrabold uppercase tracking-wide text-foreground-mute" style={{ left: `${(i / span) * 100}%` }}>
                {i + 1 <= Math.ceil(span - 1) ? `Step ${i + 1}` : ""}
              </span>
            ))}
          </div>
          {Array.from({ length: steps }, (_, i) => (
            <span key={i} aria-hidden className="absolute bottom-0 w-px bg-line" style={{ left: `${(i / span) * 100}%`, top: 14 }} />
          ))}
          {rows.map((r) => (
            <div key={r.key} className="relative border-t border-line/60" style={{ height: ROW_H * r.tracks }}>
              {r.bars.map((b) => {
                const start = live?.id === b.line.id ? live.start : b.start;
                const selected = selectedLineId === b.line.id;
                return (
                  <button
                    key={b.line.id}
                    type="button"
                    onPointerDown={(e) => down(e, b.line.id, b.start)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    aria-label={`${LINE_TYPE_NAME[b.line.type]}, step ${b.step}${b.lag ? `, starts ${b.lag === 0.25 ? "a quarter" : "halfway"} in` : ""}`}
                    className={`absolute flex h-[22px] cursor-grab items-center overflow-hidden whitespace-nowrap rounded-md px-2 text-[10px] font-extrabold uppercase tracking-wide text-white active:cursor-grabbing ${
                      selected ? "ring-2 ring-accent ring-offset-1 ring-offset-raised" : ""
                    } ${live?.id === b.line.id ? "opacity-80" : ""}`}
                    style={{ top: b.track * ROW_H + 4, left: `${(start / span) * 100}%`, width: `${(BAR_LENGTH / span) * 100}%`, background: LINE_COLOR_HEX[b.line.color], touchAction: "none" }}
                  >
                    {LINE_TYPE_NAME[b.line.type]}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
