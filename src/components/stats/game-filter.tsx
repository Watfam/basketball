"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export type FilterGame = { key: string; label: string; short: string; date: string; result: "W" | "L" | "T" };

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
    <div className="grp" role="group" aria-label="Which games">
      <span className="lbl">Games</span>
      <div className="seg">
        <Link href={hrefFor([])} scroll={false} aria-current={all ? "true" : undefined}>
          All {games.length}
        </Link>
        {quick.map((q) => (
          <Link key={q.id} href={hrefFor(q.keys)} scroll={false} aria-current={same(selected, q.keys) ? "true" : undefined}>
            {q.label}
          </Link>
        ))}
        {[...games].reverse().map((g) => (
          <Link key={g.key} href={hrefFor(toggle(g.key))} scroll={false} aria-current={on.has(g.key) ? "true" : undefined} title={`${g.label} (${g.result})`}>
            {g.short}
          </Link>
        ))}
      </div>
    </div>
  );
}
