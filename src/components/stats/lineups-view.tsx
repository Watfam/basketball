import Link from "next/link";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { fix, minutes, pct, signed, tovRate } from "@/lib/stats/derive";
import { lineupRatings, pairRatings, type LineupRating } from "@/lib/stats/quarters";
import { Card } from "@/components/ui/card";
import { Section } from "./ui";
import { GuideButton, Term } from "./term";
import { ColdLineups, DROUGHT_MIN, DroughtList, type ColdLineup } from "./droughts-view";
import { droughtsOf } from "@/lib/stats/droughts";

type Who = { jersey: string; name: string };

export function lineupNames(ids: string[], names: Map<string, Who>) {
  return ids
    .map((id) => {
      const p = names.get(id);
      return p ? `#${p.jersey} ${p.name.split(" ").slice(-1)[0]}` : id;
    })
    .join(", ");
}

const tone = (v: number | null) => (v === null || Math.abs(v) < 0.5 ? "text-foreground-mute" : v > 0 ? "text-data-positive" : "text-danger");
const sgn = (v: number | null) => (v === null ? "–" : signed(Math.round(v)));

/** Five-man groups need this many of our possessions before the rating means much. */
const MIN_LINEUP = 10;
const MIN_PAIR = 20;

function Row({ l, names, small }: { l: LineupRating; names: Map<string, Who>; small?: boolean }) {
  const efg = (x: LineupRating["us"]) => (x.fga ? (x.fgm + 0.5 * x.tpm) / x.fga : null);
  return (
    <div className="px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-snug text-foreground">{lineupNames(l.players, names)}</p>
          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
            {Math.round(l.possUs)} possessions - {l.sec > 0 ? `${minutes(l.sec)} min - ` : ""}
            {l.pf}-{l.pa} - {l.games} {l.games === 1 ? "game" : "games"}
          </p>
        </div>
        <div className="text-right">
          <p className={`font-display text-2xl leading-none tabular-nums ${tone(small ? l.pf - l.pa : l.net)}`}>
            {small ? signed(l.pf - l.pa) : sgn(l.net)}
          </p>
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">{small ? "points" : <Term k="netper100">net / 100</Term>}</p>
        </div>
      </div>
      <div className={`mt-2 grid-cols-4 gap-1.5 text-center ${small ? "hidden" : "grid"}`}>
        {[
          ["Off", fix(l.ortg, 0), "ortg"],
          ["Def", fix(l.drtg, 0), "ortg"],
          ["eFG", `${pct(efg(l.us))} / ${pct(efg(l.opp))}`, "efg"],
          ["TO%", `${pct(tovRate(l.us))} / ${pct(tovRate(l.opp))}`, "tovpct"],
        ].map(([k, v, t]) => (
          <div key={k} className="rounded-lg bg-raised px-1 py-1">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute"><Term k={t}>{k}</Term></p>
            <p className="text-[11px] font-bold text-foreground tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] font-semibold text-foreground-mute">
        Plays by quarter: {l.byQuarter.map((n, i) => `Q${i + 1} ${n}`).join(" - ")}
      </p>
    </div>
  );
}

const SORTS = [
  { id: "used", label: "Most used" },
  { id: "best", label: "Best net" },
  { id: "worst", label: "Worst net" },
] as const;
type SortId = (typeof SORTS)[number]["id"];
const USED_LIMIT = 15;

export function LineupsView({ season, base, sort: sortParam, showAll, scoped, keep = "" }: { season: SeasonAnalysis; base: string; sort?: string; showAll?: boolean; scoped?: boolean; keep?: string }) {
  const where = scoped ? (season.games.length === 1 ? "this game" : `these ${season.games.length} games`) : "this season";
  const names = new Map<string, Who>(season.players.map((p) => [p.id, p]));
  const gamesQs = (scoped ? `&games=${season.games.map((g) => encodeURIComponent(g.key)).join(",")}` : "") + keep;
  const sort: SortId = SORTS.some((s) => s.id === sortParam) ? (sortParam as SortId) : "used";
  const all = lineupRatings(season.games);
  const eligible = all.filter((l) => l.possUs >= MIN_LINEUP && l.net !== null);
  const ranked =
    sort === "used"
      ? [...all].filter((l) => l.possUs > 0 || l.sec > 0).sort((a, b) => b.possUs - a.possUs || b.sec - a.sec)
      : eligible.sort((a, b) => (sort === "best" ? (b.net ?? 0) - (a.net ?? 0) : (a.net ?? 0) - (b.net ?? 0)));
  const shown = sort === "used" && !showAll ? ranked.slice(0, USED_LIMIT) : ranked;
  const small = sort === "used" ? [] : all.filter((l) => l.possUs < MIN_LINEUP && l.possUs >= 4).sort((a, b) => b.possUs - a.possUs).slice(0, 8);
  const pairs = pairRatings(season.games).filter((l) => l.possUs >= MIN_PAIR && l.net !== null).sort((a, b) => (b.net ?? 0) - (a.net ?? 0));
  const bestPairs = pairs.slice(0, 5);
  const worstPairs = pairs.length > 5 ? pairs.slice(-5).reverse() : [];

  const droughts = season.games.flatMap((g) => droughtsOf(g));
  const timedGames = season.games.filter((g) => g.log.hasClock).length;
  const byQuarter = [1, 2, 3, 4].map((q) => droughts.filter((d) => d.q === q).length);
  const floor = new Map(all.map((l) => [l.key, l.sec]));
  const coldSec = new Map<string, ColdLineup>();
  for (const d of droughts)
    for (const l of d.lineups) {
      const key = l.players.join("+");
      const cur = coldSec.get(key);
      if (cur) cur.droughtSec += l.sec;
      else coldSec.set(key, { players: l.players, droughtSec: l.sec, totalSec: floor.get(key) ?? 0 });
    }
  const cold = [...coldSec.values()]
    .filter((r) => r.totalSec >= 120 && r.droughtSec >= 60)
    .sort((a, b) => b.droughtSec / b.totalSec - a.droughtSec / a.totalSec)
    .slice(0, 6);
  const longest = [...droughts].sort((a, b) => b.sec - a.sec).slice(0, 6);

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">How to read this</p>
        <p className="mt-1 text-sm leading-relaxed text-foreground">
          Each group is rated by <strong>net per 100 possessions</strong>: points we score minus points we give up while those five were on the floor, scaled to a full game pace. Off and Def are the two halves (points per 100 possessions, our offense and our defense). eFG and TO show us / them: TO is a plain count of turnovers we made and turnovers we forced while the group was on the floor. A group needs about {MIN_LINEUP} possessions before the number says much.
        </p>
      </Card>

      <div className="flex flex-wrap gap-2">
        {SORTS.map((s) => (
          <Link
            key={s.id}
            href={`${base}?tab=lineups${s.id === "used" ? "" : `&sort=${s.id}`}${gamesQs}`}
            scroll={false}
            className={`rounded-full border px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide ${sort === s.id ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-foreground-dim"}`}
          >
            {s.label}
          </Link>
        ))}
      </div>

      {shown.length > 0 ? (
        <Section
          eyebrow={sort === "used" ? `${ranked.length} different groups ${scoped ? `in ${where}` : "this season"}` : `${ranked.length} groups with ${MIN_LINEUP}+ possessions`}
          title="Five-man lineups"
          aside={<GuideButton label="What these mean" keys={["netper100", "ortg", "efg", "tovpct", "poss"]} />}
        >
          <Card className="divide-y divide-line">
            {shown.map((l) => (
              <div key={l.key} className={l.possUs < MIN_LINEUP ? "opacity-70" : undefined}>
                <Row l={l} names={names} />
              </div>
            ))}
          </Card>
          {sort === "used" && (
            <p className="text-[11px] text-foreground-mute">
              Ranked by possessions played together, across {scoped ? where : "every game"}. Faded groups have under {MIN_LINEUP} possessions, so treat their ratings as noise.{" "}
              {ranked.length > USED_LIMIT && (showAll ? (
                <Link href={`${base}?tab=lineups${gamesQs}`} className="underline">Show fewer</Link>
              ) : (
                <Link href={`${base}?tab=lineups&all=1${gamesQs}`} className="underline">Show all {ranked.length}</Link>
              ))}
            </p>
          )}
        </Section>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-sm text-foreground-dim">
          No five-man group has {MIN_LINEUP} possessions together {scoped ? `in ${where}` : "yet"}. {scoped ? "Try Most used, or pick more games." : "Pairs below need less data."}
        </p>
      )}

      {small.length > 0 && (
        <Section eyebrow="Too few possessions to trust" title="Small samples">
          <Card className="divide-y divide-line opacity-80">
            {small.map((l) => (
              <Row key={l.key} l={l} names={names} small />
            ))}
          </Card>
        </Section>
      )}

      {bestPairs.length > 0 && (
        <Section eyebrow={`Pairs with ${MIN_PAIR}+ possessions together`} title="Best and worst pairs">
          <Card className="overflow-x-auto px-4 py-2">
            <table className="w-full min-w-[22rem] text-sm tabular-nums">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-foreground-mute">
                  <th className="py-1.5 text-left">Pair</th>
                  <th className="px-2 py-1.5 text-right">Poss</th>
                  <th className="px-2 py-1.5 text-right">Score</th>
                  <th className="px-2 py-1.5 text-right">Net/100</th>
                </tr>
              </thead>
              <tbody>
                {[...bestPairs, ...worstPairs.filter((w) => !bestPairs.includes(w))].map((l, i) => (
                  <tr key={l.key} className={`border-t ${i === bestPairs.length ? "border-line-strong" : "border-line"}`}>
                    <th scope="row" className="py-2 pr-2 text-left text-xs font-bold text-foreground">{lineupNames(l.players, names)}</th>
                    <td className="px-2 py-2 text-right text-foreground-dim">{Math.round(l.possUs)}</td>
                    <td className="px-2 py-2 text-right text-foreground-dim">{l.pf}-{l.pa}</td>
                    <td className={`px-2 py-2 text-right font-extrabold ${tone(l.net)}`}>{sgn(l.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <p className="text-[11px] text-foreground-mute">Best five first, then the worst five. Every two players who shared the floor, across all the groups they played in.</p>
        </Section>
      )}

      {droughts.length > 0 && (
        <Section
          eyebrow={`${droughts.length} stretches of ${DROUGHT_MIN}+ minutes without a point, ${timedGames} timed ${timedGames === 1 ? "game" : "games"}`}
          title="When we got stagnant"
        >
          <p className="text-xs leading-relaxed text-foreground-dim">
            By quarter: {byQuarter.map((n, i) => `Q${i + 1} ${n}`).join(" - ")}. Each stretch lists the groups that were on the floor and how long. Use it to decide who to try, and who to pair, when the offense stalls.
          </p>
          <Card>
            <DroughtList droughts={longest} names={names} base={base} showGame />
          </Card>
          {cold.length > 0 && (
            <>
              <p className="pt-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-foreground-mute">Groups that spent the most of their time in a drought</p>
              <Card>
                <ColdLineups rows={cold} names={names} />
              </Card>
              <p className="text-[11px] text-foreground-mute">Share of each group&apos;s floor time that fell inside a stagnant stretch. Small samples, so use it as a place to look, not a verdict.</p>
            </>
          )}
        </Section>
      )}

      <p className="text-center text-[11px] text-foreground-mute">
        Want to know why a quarter goes wrong? <Link href={`${base}?tab=quarters`} className="underline">Open the Quarters tab</Link>.
      </p>
    </div>
  );
}
