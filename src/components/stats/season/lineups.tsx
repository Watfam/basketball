import Link from "next/link";
import type { SeasonAnalysis } from "@/lib/stats/season";
import { builderData, liteLineups, type Focus } from "@/lib/stats/builder";
import { droughtsOf, DROUGHT_SEC } from "@/lib/stats/droughts";
import { lineupRatings, pairRatings, type LineupRating } from "@/lib/stats/quarters";
import { LineupsExplorer, type GroupRow, type Who } from "./lineups-explorer";
import { Jt } from "./jt";
import { Section } from "./section";
import { mins } from "./format";

const rowOf = (r: LineupRating, lite: ReturnType<typeof liteLineups>[number]): GroupRow => ({ ...lite, netByQuarter: r.netByQuarter });

/** Best groups, pairs and the lineup builder, then the groups that were on the floor when the offense stalled. */
export function LineupsView({ season, base, keep, initial, initialFocus, where }: { season: SeasonAnalysis; base: string; keep: string; initial: string[]; initialFocus: Focus; where: string }) {
  const toRows = (rs: LineupRating[]) => {
    const lite = liteLineups(rs);
    const by = new Map(rs.map((r) => [r.key, r]));
    return lite.map((l) => rowOf(by.get(l.key)!, l));
  };
  const groups = lineupRatings(season.games);
  const who: Record<string, Who> = Object.fromEntries(season.players.map((p) => [p.id, { jersey: p.jersey, name: p.name }]));

  const floor = new Map(groups.map((l) => [l.key, l.sec]));
  const cold = new Map<string, { players: string[]; droughtSec: number; totalSec: number }>();
  for (const d of season.games.flatMap((g) => droughtsOf(g)))
    for (const l of d.lineups) {
      const key = l.players.join("+");
      const cur = cold.get(key);
      if (cur) cur.droughtSec += l.sec;
      else cold.set(key, { players: l.players, droughtSec: l.sec, totalSec: floor.get(key) ?? 0 });
    }
  const rowsCold = [...cold.values()]
    .filter((r) => r.totalSec >= 120 && r.droughtSec >= 60)
    .sort((a, b) => b.droughtSec / b.totalSec - a.droughtSec / a.totalSec)
    .slice(0, 6);

  return (
    <>
      <Section id="li" title="Lineups" note="Who has played well together, and what any five would add up to.">
        <LineupsExplorer rows={toRows(groups)} pairs={toRows(pairRatings(season.games))} who={who} data={builderData(season.games)} initial={initial} initialFocus={initialFocus} where={where} />
      </Section>

      {rowsCold.length > 0 && (
        <Section id="li-c" title="Cold lineups" note={`Groups that spent the most of their floor time inside a stretch of ${DROUGHT_SEC / 60}+ minutes without a made basket.`}>
          <div className="panel">
            {rowsCold.map((r) => (
              <div key={r.players.join("+")} className="lrow" style={{ cursor: "default" }}>
                <span className="jts">
                  {r.players.map((id) => (
                    <Jt key={id} sm jersey={who[id]?.jersey ?? "?"} name={who[id]?.name} />
                  ))}
                </span>
                <span className="lm">
                  <b>{mins(r.droughtSec)}</b>
                  <small>dry</small>
                </span>
                <span className="ln">
                  <b style={{ color: "var(--bad-ink)" }}>{Math.round((r.droughtSec / r.totalSec) * 100)}%</b>
                  <small>OF TIME</small>
                </span>
                <span className="lo">
                  {mins(r.droughtSec)} of {mins(r.totalSec)} together was spent in a dry spell.
                </span>
                <span />
              </div>
            ))}
          </div>
          <p className="fn">
            Small samples, so use it as a place to look, not a verdict. <Link href={`${base}?tab=periods${keep}#pe-d`} className="lk">See the longest dry spells</Link>.
          </p>
        </Section>
      )}
    </>
  );
}
