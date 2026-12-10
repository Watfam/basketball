"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IMPORTANCE, LEADS, describeSituation, isActive, type Situation } from "@/lib/stats/situation";

/**
 * Pick the stretch of the game a view covers: how much it mattered (meaningful, close, clutch, garbage time) and
 * who was ahead. Both live in the address as sit= and lead= so a view can be bookmarked and shared.
 */
export function SituationFilter({ situation, path, tab, summary }: { situation: Situation; path: string; tab: string; summary?: string }) {
  const params = useSearchParams();

  const hrefFor = (patch: Partial<Situation>) => {
    const next = new URLSearchParams(params.toString());
    if (tab !== "overview") next.set("tab", tab);
    next.delete("all");
    const merged = { ...situation, ...patch };
    if (merged.importance === "all") next.delete("sit");
    else next.set("sit", merged.importance);
    if (merged.lead === "all") next.delete("lead");
    else next.set("lead", merged.lead);
    const qs = next.toString();
    return qs ? `${path}?${qs}` : path;
  };

  const active = isActive(situation);
  const blurb = IMPORTANCE.find((i) => i.id === situation.importance)?.blurb;
  const leadBlurb = LEADS.find((l) => l.id === situation.lead)?.blurb;

  return (
    <>
      <div className="grp" role="group" aria-label="How much the play mattered">
        <span className="lbl">Situation</span>
        <div className="seg">
          {IMPORTANCE.map((i) => (
            <Link key={i.id} href={hrefFor({ importance: i.id })} scroll={false} aria-current={situation.importance === i.id ? "true" : undefined}>
              {i.label}
            </Link>
          ))}
        </div>
      </div>
      <div className="grp" role="group" aria-label="Who was ahead">
        <span className="lbl">Score</span>
        <div className="seg">
          {LEADS.map((l) => (
            <Link key={l.id} href={hrefFor({ lead: l.id })} scroll={false} aria-current={situation.lead === l.id ? "true" : undefined}>
              {l.label}
            </Link>
          ))}
        </div>
      </div>
      {active && (
        <p className="fnote">
          <b>{describeSituation(situation)}.</b> {[situation.importance !== "all" ? blurb : null, situation.lead !== "all" ? leadBlurb : null].filter(Boolean).join(" ")}
          {summary ? ` ${summary}` : ""}{" "}
          <Link href={hrefFor({ importance: "all", lead: "all" })} scroll={false}>
            Clear
          </Link>
        </p>
      )}
    </>
  );
}
