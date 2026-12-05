"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export type FilterGame = { key: string; label: string; date: string; result: "W" | "L" | "T" };

const chip = (on: boolean) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
    on ? "border-foreground bg-foreground text-background" : "border-line bg-surface text-foreground-dim hover:border-line-strong"
  }`;

const dot = (r: FilterGame["result"]) => (r === "W" ? "bg-data-positive" : r === "L" ? "bg-danger" : "bg-foreground-mute");

/**
 * Pick which games a view covers: one, several, or all. The choice lives in the address as
 * games=a,b so it can be bookmarked and survives a refresh. Games are listed oldest first.
 */
export function GameFilter({ games, selected, path }: { games: FilterGame[]; selected: string[]; path: string }) {
  const params = useSearchParams();

  const hrefFor = (keys: string[]) => {
    const next = new URLSearchParams(params.toString());
    next.delete("all");
    if (keys.length === 0 || keys.length === games.length) next.delete("games");
    else next.set("games", keys.join(","));
    const qs = next.toString();
    return qs ? `${path}?${qs}` : path;
  };

  const on = new Set(selected);
  const all = selected.length === 0;
  const toggle = (key: string) => {
    const base = all ? [] : selected;
    return base.includes(key) ? base.filter((k) => k !== key) : games.filter((g) => base.includes(g.key) || g.key === key).map((g) => g.key);
  };

  const quick = [
    { id: "last3", label: "Last 3", keys: games.slice(-3).map((g) => g.key) },
    { id: "wins", label: "Wins", keys: games.filter((g) => g.result === "W").map((g) => g.key) },
    { id: "losses", label: "Losses", keys: games.filter((g) => g.result === "L").map((g) => g.key) },
  ].filter((q) => q.keys.length > 0 && q.keys.length < games.length);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

  return (
    <div className="space-y-2" role="group" aria-label="Which games">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Games</p>
        <p className="text-[11px] font-bold text-foreground-mute">
          {all ? `All ${games.length}` : `${selected.length} of ${games.length}`}
          {!all && (
            <>
              {" · "}
              <Link href={hrefFor([])} scroll={false} className="underline">Clear</Link>
            </>
          )}
        </p>
      </div>
      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex gap-2">
          <Link href={hrefFor([])} scroll={false} aria-current={all ? "true" : undefined} className={chip(all)}>All games</Link>
          {quick.map((q) => (
            <Link key={q.id} href={hrefFor(q.keys)} scroll={false} aria-current={same(selected, q.keys) ? "true" : undefined} className={chip(same(selected, q.keys))}>
              {q.label}
            </Link>
          ))}
          <span aria-hidden className="mx-0.5 w-px shrink-0 self-stretch bg-line" />
          {[...games].reverse().map((g) => (
            <Link key={g.key} href={hrefFor(toggle(g.key))} scroll={false} aria-current={on.has(g.key) ? "true" : undefined} className={`${chip(on.has(g.key))} inline-flex items-center gap-1.5`}>
              <span aria-hidden className={`size-1.5 rounded-full ${dot(g.result)}`} />
              {g.label}
            </Link>
          ))}
        </div>
      </div>
      {all && <p className="text-[11px] text-foreground-mute">Tap games to look at just those. Pick one, or several to see how groups did across them.</p>}
    </div>
  );
}
