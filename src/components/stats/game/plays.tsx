"use client";

import { memo, useMemo } from "react";
import { describeEvent, timeLabel } from "@/lib/stats/describe";
import type { GameModel } from "./model";

/** Latest scoring up to the cursor, and the plays that moved the win chance most. Tap one to move the chart there. */
export const Plays = memo(function Plays({ m, endSec, onJump }: { m: GameModel; endSec: number; onJump: (k: number) => void }) {
  const { data, flowSec } = m;
  const { flow, log, usName } = data;

  const recent = useMemo(() => {
    const out: number[] = [];
    for (let k = flow.length - 1; k >= 1 && out.length < 10; k--) if (flowSec[k] <= endSec + 1e-6) out.push(k);
    return out;
  }, [flow, flowSec, endSec]);

  const swings = useMemo(
    () =>
      flow
        .map((f, k) => ({ f, k }))
        .filter(({ k }) => k > 0)
        .sort((a, b) => Math.abs(b.f.dwp) - Math.abs(a.f.dwp))
        .slice(0, 6),
    [flow],
  );

  const line = (k: number, right: React.ReactNode) => {
    const f = flow[k];
    const prev = flow[k - 1];
    const ours = f.us > prev.us;
    return (
      <button key={k} type="button" className="li" onClick={() => onJump(k)}>
        <span className="tm">{timeLabel(log, f)}</span>
        <span className="tx" style={{ color: ours ? "var(--us-ink)" : "var(--them-ink)" }}>
          <i className="chip-d" style={{ background: ours ? "var(--us)" : "var(--them)" }} />
          {describeEvent(log, log.events[f.i])}
        </span>
        <span className="sx">{right}</span>
      </button>
    );
  };

  return (
    <div className="lists">
      <div>
        <h3 className="lbl" style={{ padding: "14px 12px 6px" }}>
          Scoring through the window
        </h3>
        {recent.length === 0 ? (
          <div className="empty pad">Nothing yet. Press play.</div>
        ) : (
          recent.map((k) => line(k, `${flow[k].us}-${flow[k].opp}`))
        )}
      </div>
      <div>
        <h3 className="lbl" style={{ padding: "14px 12px 6px" }}>
          Biggest swings in win chance
        </h3>
        {swings.map(({ f, k }) =>
          line(
            k,
            <span className={f.dwp >= 0 ? "pos" : "neg"} title={`${usName} win chance`}>
              {f.dwp >= 0 ? "+" : "−"}
              {Math.abs(Math.round(f.dwp * 100))}%
            </span>,
          ),
        )}
      </div>
    </div>
  );
});
