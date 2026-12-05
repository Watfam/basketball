import Link from "next/link";
import { clock, minutes } from "@/lib/stats/derive";
import { periodLabel } from "@/lib/stats/describe";
import { DROUGHT_SEC, type Drought } from "@/lib/stats/droughts";
import { lineupNames } from "./lineups-view";

type Who = { jersey: string; name: string };

const span = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export function DroughtList({ droughts, names, base, showGame }: { droughts: Drought[]; names: Map<string, Who>; base?: string; showGame?: boolean }) {
  return (
    <div className="divide-y divide-line">
      {droughts.map((d, i) => (
        <div key={`${d.gameKey}-${d.q}-${i}`} className="px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground">
                {span(d.sec)} without a point
                <span className="ml-2 text-xs font-semibold text-foreground-mute">
                  {periodLabel(d.q)} {clock(d.fromClock)} to {clock(d.toClock)}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-foreground-mute">
                {d.fgm}-{d.fga} shooting - {d.tov} {d.tov === 1 ? "turnover" : "turnovers"} - they scored {d.oppPts}
                {showGame && base && (
                  <>
                    {" - "}
                    <Link href={`${base}/games/${d.gameKey}`} className="underline">vs {d.opponent}</Link>
                  </>
                )}
              </p>
            </div>
          </div>
          <ul className="mt-1.5 space-y-0.5">
            {d.lineups.slice(0, 3).map((l) => (
              <li key={l.players.join("+")} className="text-[11px] leading-snug text-foreground-dim">
                <span className="font-bold tabular-nums text-foreground">{span(l.sec)}</span> {lineupNames(l.players, names)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export interface ColdLineup {
  players: string[];
  droughtSec: number;
  totalSec: number;
}

/** Five-man groups ranked by how much of their floor time came during a drought. */
export function ColdLineups({ rows, names }: { rows: ColdLineup[]; names: Map<string, Who> }) {
  return (
    <div className="divide-y divide-line">
      {rows.map((r) => (
        <div key={r.players.join("+")} className="flex items-center gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 text-xs font-bold leading-snug text-foreground">{lineupNames(r.players, names)}</p>
          <div className="text-right">
            <p className="font-display text-xl leading-none tabular-nums text-danger">{Math.round((r.droughtSec / r.totalSec) * 100)}%</p>
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">
              {minutes(r.droughtSec)} of {minutes(r.totalSec)} min
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export const DROUGHT_MIN = DROUGHT_SEC / 60;
