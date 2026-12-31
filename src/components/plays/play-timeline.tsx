"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayerLabels } from "@/components/plays/player-labels";
import { LINE_COLOR_HEX } from "@/components/plays/play-court";
import { haptic } from "@/lib/haptics";
import { BAR_LENGTH, slotFromUnits, type LaneKey } from "@/lib/plays/lanes";
import { LINE_TYPE_NAME } from "@/lib/plays/marks";
import { buildSegments, PX_PER_UNIT, rowTops, segmentOffsets, totalHeight, totalUnits, tracksForKey, unionKeys } from "@/lib/plays/play-timeline";
import type { Lag } from "@/lib/plays/sequence";
import type { Frame } from "@/lib/plays/types";

const LABEL_W = 40;
const ROW_H = 22;
const HEADER_H = 13;
/** Room at the very end of the rail for the final step's own marker — it has no segment (nothing
 * transitions out of the last frame), so it would otherwise just be where the timeline stops. */
const END_PAD = 48;

/**
 * Every step's beat lanes, laid end to end as one continuous rail instead of a popup you reopen per
 * step. Drag a bar within its own step to change when it starts; tap it to jump the editor to that step
 * with the line selected. A bar can't be dragged into a neighboring step — it pins at its own segment's
 * edge instead, since reassigning a line to a different frame isn't something this panel does.
 */
export function PlayTimeline({
  frames,
  activeIndex,
  selectedLineId,
  onSelect,
  onMove,
  onJumpStep,
  onClose,
}: {
  frames: Frame[];
  activeIndex: number;
  selectedLineId: string | null;
  onSelect: (frameIndex: number, lineId: string) => void;
  onMove: (frameIndex: number, lineId: string, step: number | "new", lag: 0 | Lag) => void;
  onJumpStep: (frameIndex: number) => void;
  onClose: () => void;
}) {
  const { say } = usePlayerLabels();
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ frameIndex: number; lineId: string; grab: number; startX: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ frameIndex: number; lineId: string; start: number } | null>(null);
  const [showDefense, setShowDefense] = useState(true);

  const segments = buildSegments(frames);
  const offsets = segmentOffsets(segments);
  const allKeys = unionKeys(segments);
  const hasDefense = allKeys.some((k) => k.startsWith("X"));
  const keys = showDefense ? allKeys : allKeys.filter((k) => !k.startsWith("X"));
  const tops = rowTops(keys, segments, ROW_H);
  const rowHeight = (k: LaneKey) => ROW_H * tracksForKey(segments, k);

  const endX = totalUnits(segments) * PX_PER_UNIT;
  const lastFrameIndex = frames.length - 1;

  // Keeps the active step reachable without hunting for it, same as the step-chip rail does.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atEnd = activeIndex >= segments.length;
    const left = atEnd ? endX : offsets[activeIndex] * PX_PER_UNIT;
    const right = atEnd ? endX + END_PAD : left + segments[activeIndex].span * PX_PER_UNIT;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);
  const name = (k: LaneKey) => (k === "ball" ? "Ball" : k === "other" ? "Other" : k.startsWith("O") ? say(k) : k);
  const width = endX + END_PAD;
  const height = totalHeight(keys, segments, ROW_H);

  const unitsAt = (clientX: number) => {
    const r = scrollRef.current?.getBoundingClientRect();
    if (!r) return 0;
    return (clientX - r.left + scrollRef.current!.scrollLeft) / PX_PER_UNIT;
  };

  function down(e: React.PointerEvent, frameIndex: number, lineId: string, barStart: number) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const grab = unitsAt(e.clientX) - (offsets[frameIndex] + barStart);
    drag.current = { frameIndex, lineId, grab, startX: e.clientX, moved: false };
    onSelect(frameIndex, lineId);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 4) return;
    d.moved = true;
    const span = segments[d.frameIndex].span;
    const withinSegment = unitsAt(e.clientX) - d.grab - offsets[d.frameIndex];
    setLive({ frameIndex: d.frameIndex, lineId: d.lineId, start: Math.max(0, Math.min(span - BAR_LENGTH, withinSegment)) });
  }

  function up() {
    const d = drag.current;
    drag.current = null;
    const at = live;
    setLive(null);
    if (!d || !d.moved || !at) return;
    const { step, lag } = slotFromUnits(at.start, frames[d.frameIndex].lines);
    haptic("tap");
    onMove(d.frameIndex, d.lineId, step, lag);
  }

  if (segments.every((s) => s.rows.length === 0)) {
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
    <div className="flex min-h-0 flex-col border-t border-line bg-raised px-3 py-2">
      <div className="mb-1 flex shrink-0 items-center gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">Full timeline</span>
        <span className="hidden text-[10px] text-foreground-mute sm:inline">Drag a bar earlier or later</span>
        {hasDefense && (
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              setShowDefense((v) => !v);
            }}
            aria-pressed={showDefense}
            className={`rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
              showDefense ? "border-line-strong text-foreground-mute hover:text-foreground" : "border-accent bg-accent/10 text-accent"
            }`}
          >
            {showDefense ? "Hide defense" : "Show defense"}
          </button>
        )}
        <button type="button" onClick={onClose} className="ml-auto rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute hover:text-foreground">
          Hide
        </button>
      </div>
      {/* This is the one part that scrolls — the header above stays put, so you always keep your bearings
          (what panel this is, the defense toggle, Hide) while paging through a tall row list below it. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="flex">
        <div style={{ width: LABEL_W }} className="shrink-0">
          <div style={{ height: HEADER_H }} />
          {keys.map((k) => (
            <div key={k} style={{ height: rowHeight(k) }} className="flex items-center text-[10px] font-extrabold text-foreground-dim">
              {name(k)}
            </div>
          ))}
        </div>
        <div ref={scrollRef} className="relative min-w-0 flex-1 select-none overflow-x-auto">
          <div className="relative" style={{ width, height: height + HEADER_H }}>
            {activeIndex < segments.length ? (
              <span
                aria-hidden
                className="absolute bottom-0 top-0 bg-accent/5"
                style={{ left: offsets[activeIndex] * PX_PER_UNIT, width: segments[activeIndex].span * PX_PER_UNIT }}
              />
            ) : (
              <span aria-hidden className="absolute bottom-0 top-0 bg-accent/5" style={{ left: endX, width: END_PAD }} />
            )}
            {segments.map((s, i) => (
              <span key={`line-${s.frameIndex}`} aria-hidden className="absolute bottom-0 top-0 border-l border-line-strong" style={{ left: offsets[i] * PX_PER_UNIT }} />
            ))}
            <span aria-hidden className="absolute bottom-0 top-0 border-l border-line-strong" style={{ left: endX }} />
            {segments.map((s) => (
              <button
                key={`label-${s.frameIndex}`}
                type="button"
                onClick={() => {
                  haptic("tap");
                  onJumpStep(s.frameIndex);
                }}
                className={`absolute rounded px-1 text-[9px] font-extrabold uppercase tracking-wide hover:text-foreground ${
                  s.frameIndex === activeIndex ? "text-accent" : "text-foreground-mute"
                }`}
                style={{ left: offsets[s.frameIndex] * PX_PER_UNIT + 2, top: 0 }}
              >
                Step {s.frameIndex + 1}
              </button>
            ))}
            {/* The last step never gets a segment of its own — nothing transitions out of it — so without
                this it would look like the play just stops one step early. */}
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                onJumpStep(lastFrameIndex);
              }}
              className={`absolute rounded px-1 text-[9px] font-extrabold uppercase tracking-wide hover:text-foreground ${
                lastFrameIndex === activeIndex ? "text-accent" : "text-foreground-mute"
              }`}
              style={{ left: endX + 2, top: 0 }}
            >
              Step {lastFrameIndex + 1}
            </button>
            {keys.map((k) => (
              <div key={`row-${k}`} className="absolute border-t border-line/60" style={{ top: HEADER_H + tops.get(k)!, left: 0, right: 0, height: rowHeight(k) }} />
            ))}
            {segments.flatMap((s) =>
              s.rows
                .filter((r) => keys.includes(r.key))
                .flatMap((r) => {
                  const rowTop = tops.get(r.key)!;
                  return r.bars.map((b) => {
                    const dragging = live?.frameIndex === s.frameIndex && live.lineId === b.line.id;
                    const start = dragging ? live.start : b.start;
                    const selected = selectedLineId === b.line.id;
                    return (
                      <button
                        key={`${s.frameIndex}-${b.line.id}`}
                        type="button"
                        onPointerDown={(e) => down(e, s.frameIndex, b.line.id, b.start)}
                        onPointerMove={move}
                        onPointerUp={up}
                        onPointerCancel={up}
                        aria-label={`${LINE_TYPE_NAME[b.line.type]}, step ${s.frameIndex + 1}, beat ${b.step}${b.lag ? `, starts ${b.lag === 0.25 ? "a quarter" : "halfway"} in` : ""}`}
                        className={`absolute flex h-4 cursor-grab items-center overflow-hidden whitespace-nowrap rounded px-1.5 text-[9px] font-extrabold uppercase tracking-wide text-white active:cursor-grabbing ${
                          selected ? "ring-2 ring-accent ring-offset-1 ring-offset-raised" : ""
                        } ${dragging ? "opacity-80" : ""}`}
                        style={{
                          top: HEADER_H + rowTop + b.track * ROW_H + 3,
                          left: (offsets[s.frameIndex] + start) * PX_PER_UNIT,
                          width: BAR_LENGTH * PX_PER_UNIT,
                          background: LINE_COLOR_HEX[b.line.color],
                          touchAction: "none",
                        }}
                      >
                        {LINE_TYPE_NAME[b.line.type]}
                      </button>
                    );
                  });
                }),
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
