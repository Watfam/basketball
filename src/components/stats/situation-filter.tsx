"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IMPORTANCE, LEADS, describeSituation, isActive, type Situation } from "@/lib/stats/situation";

const chip = (on: boolean) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
    on ? "border-foreground bg-foreground text-background" : "border-line bg-surface text-foreground-dim hover:border-line-strong"
  }`;

/**
 * Pick the stretch of the game a view covers: how much it mattered (meaningful, close, clutch, garbage time) and
 * who was ahead. Both live in the address as sit= and lead= so a view can be bookmarked and shared.
 */
export function SituationFilter({ situation, path, tab, summary }: { situation: Situation; path: string; tab: string; summary?: string }) {
  const params = useSearchParams();

  const hrefFor = (patch: Partial<Situation>) => {
    const next = new URLSearchParams(params.toString());
    next.set("tab", tab);
    next.delete("all");
    const merged = { ...situation, ...patch };
    if (merged.importance === "all") next.delete("sit");
    else next.set("sit", merged.importance);
    if (merged.lead === "all") next.delete("lead");
    else next.set("lead", merged.lead);
    return `${path}?${next.toString()}`;
  };

  const active = isActive(situation);
  const blurb = IMPORTANCE.find((i) => i.id === situation.importance)?.blurb;
  const leadBlurb = LEADS.find((l) => l.id === situation.lead)?.blurb;

  return (
    <div className="space-y-2" role="group" aria-label="Situation">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Situation</p>
        <p className="text-[11px] font-bold text-foreground-mute">
          {active ? describeSituation(situation) : "All play"}
          {active && (
            <>
              {" · "}
              <Link href={hrefFor({ importance: "all", lead: "all" })} scroll={false} className="underline">Clear</Link>
            </>
          )}
        </p>
      </div>
      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex gap-2">
          {IMPORTANCE.map((i) => (
            <Link key={i.id} href={hrefFor({ importance: i.id })} scroll={false} aria-current={situation.importance === i.id ? "true" : undefined} className={chip(situation.importance === i.id)}>
              {i.label}
            </Link>
          ))}
        </div>
      </div>
      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex gap-2">
          {LEADS.map((l) => (
            <Link key={l.id} href={hrefFor({ lead: l.id })} scroll={false} aria-current={situation.lead === l.id ? "true" : undefined} className={chip(situation.lead === l.id)}>
              {l.label}
            </Link>
          ))}
        </div>
      </div>
      {active ? (
        <p className="text-[11px] leading-relaxed text-foreground-mute">
          {[situation.importance !== "all" ? blurb : null, situation.lead !== "all" ? leadBlurb : null].filter(Boolean).join(" ")}
          {summary ? ` ${summary}` : ""}
        </p>
      ) : (
        <p className="text-[11px] text-foreground-mute">Look at just the plays that mattered, or at how we play when ahead, behind or tied.</p>
      )}
    </div>
  );
}
