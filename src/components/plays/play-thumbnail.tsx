"use client";

import { PlayCourt } from "@/components/plays/play-court";
import { computeContentBounds, HALF_COURT_REGION, type Region } from "@/lib/plays/bounds";
import type { Frame } from "@/lib/plays/types";

/** One non-interactive picture of a step, filling its parent. */
export function StaticFrame({ frame, region }: { frame: Frame; region: Region }) {
  return (
    <PlayCourt
      frame={frame}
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
  );
}

/** A small, static cover image for a play: its opening alignment, framed to wherever the whole play happens. */
export function PlayThumbnail({ frames, halfCourt = false }: { frames: Frame[]; halfCourt?: boolean }) {
  return <StaticFrame frame={frames[0]} region={halfCourt ? HALF_COURT_REGION : computeContentBounds(frames)} />;
}
