"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PlayThumbnail } from "@/components/plays/play-thumbnail";
import { Input } from "@/components/ui/field";
import { equipmentSummary } from "@/lib/plays/board";
import type { DiagramRow } from "@/lib/plays/diagram-store";
import { haptic } from "@/lib/haptics";

export function drillMeta(d: Pick<DiagramRow, "minutes" | "frames" | "kind">): string {
  return [d.kind === "board" ? "Whiteboard" : null, d.minutes ? `${d.minutes} min` : null, equipmentSummary(d.frames) || null].filter(Boolean).join(" · ");
}

/** Every saved drill and whiteboard diagram, with a search box and tag chips. */
export function DrillBrowser({ teamId, drills }: { teamId: string; drills: DiagramRow[] }) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => [...new Set(drills.flatMap((d) => d.tags))].sort((a, b) => a.localeCompare(b)), [drills]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drills.filter((d) => (!tag || d.tags.includes(tag)) && (!q || `${d.name} ${d.about} ${d.tags.join(" ")}`.toLowerCase().includes(q)));
  }, [drills, query, tag]);

  if (!drills.length) {
    return (
      <div className="rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
        <p className="text-sm font-bold text-foreground">No drills yet</p>
        <p className="mx-auto mt-1 max-w-xs text-xs text-foreground-dim">Draw one with cones, chairs and arrows, give it a time, and drop it into a practice plan.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search drills" aria-label="Search drills" />
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={tag === t}
              onClick={() => {
                haptic("tap");
                setTag(t);
              }}
              className={`min-h-8 rounded-full border px-3 text-xs font-extrabold ${tag === t ? "border-accent bg-accent/10 text-accent" : "border-line bg-raised text-foreground-dim"}`}
            >
              {t ?? "All"}
            </button>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {shown.map((d) => (
          <li key={d.id}>
            <Link href={`/teams/${teamId}/plays/drills/${d.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 transition-colors hover:border-line-strong">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-line">
                <PlayThumbnail frames={d.frames} halfCourt={d.court === "half"} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-foreground">{d.name}</p>
                <p className="mt-0.5 truncate text-xs text-foreground-dim">{drillMeta(d) || "No time or equipment set"}</p>
                {d.tags.length > 0 && <p className="mt-1 truncate text-[11px] font-semibold text-foreground-mute">{d.tags.join(" · ")}</p>}
              </div>
            </Link>
          </li>
        ))}
        {!shown.length && <li className="py-6 text-center text-sm text-foreground-dim">Nothing matches.</li>}
      </ul>
    </div>
  );
}
