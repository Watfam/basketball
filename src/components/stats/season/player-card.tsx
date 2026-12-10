import Link from "next/link";
import type { StatLine } from "@/lib/stats/game";
import { Term } from "../term";
import { c1, mins, pc, sg1, tint, tone } from "./format";

/** The player card: a colour band for his plus-minus, the points / rebounds / assists line and a few shooting and effort numbers. */
export function PlayerCard({ jersey, name, line: l, mode = "game", href }: { jersey: string; name: string; line: StatLine; mode?: "game" | "total"; href?: string }) {
  const n = mode === "game" ? Math.max(1, l.gp) : 1;
  const nt = Math.max(1, l.timedGp);
  const pm = l.sec > 0 ? (mode === "game" ? (l.pf - l.pa) / nt : l.pf - l.pa) : null;
  const band = pm === null ? undefined : tint(pm, mode === "game" ? 10 : 20).background;
  const efg = l.fga ? `${Math.round(((l.fgm + 0.5 * l.tpm) / l.fga) * 100)}%` : "–";
  const stats: [string, string, string, boolean?][] = [
    ["FG%", "fgpct", pc(l.fgm, l.fga)],
    ["3P%", "tppct", pc(l.tpm, l.tpa)],
    ["eFG%", "efg", efg],
    ["STL", "stl", c1(l.stl / n)],
    ["TOV", "tov", c1(l.tov / n)],
    ["BLK", "blk", c1(l.blk / n)],
    ["MIN", "min", l.sec > 0 ? (mode === "game" ? mins(l.sec / nt) : mins(l.sec)) : "–", true],
    ["GP", "gp", String(l.gp), true],
  ];
  return (
    <div className="pcard" style={band ? ({ "--c": band } as React.CSSProperties) : undefined}>
      <div className="band" />
      <div className="in">
        <div className="top">
          <span className="num">#{jersey}</span>
          <span className={`pm tv-hide ${tone(pm)}`} title="Plus-minus">
            {pm === null ? "–" : sg1(pm)}
          </span>
        </div>
        <div className="nm">{href ? <Link href={href}>{name}</Link> : name}</div>
        <div className="big">
          <div>
            {c1(l.pts / n)}
            <small>
              <Term k="pts">PTS</Term>
            </small>
          </div>
          <div>
            {c1((l.oreb + l.dreb) / n)}
            <small>
              <Term k="reb">REB</Term>
            </small>
          </div>
          <div>
            {c1(l.ast / n)}
            <small>
              <Term k="ast">AST</Term>
            </small>
          </div>
        </div>
        <dl>
          {stats.map(([label, k, v, timed]) => (
            <div key={label} className={timed ? "tv-hide" : undefined}>
              <dt>
                <Term k={k}>{label}</Term>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
