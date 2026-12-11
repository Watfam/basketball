"use client";

import { useMemo, useSyncExternalStore } from "react";
import { LUCK_ZONES, luckDelta, type LuckCounts, type LuckZone } from "@/lib/stats/extras";
import { Section } from "./section";
import { pc, sg1, tone } from "./format";

const KEY = "hl-shot-luck-baselines";
const defaults = (): Record<LuckZone, number> => ({ rim: 55, paint: 40, mid: 33, three: 28 });

/**
 * Shots made against what a typical team makes from the same spots. The baselines are placeholders the coach
 * can change to a league number they trust, and are remembered on this device.
 */
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
const read = () => {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

function parse(raw: string): Record<LuckZone, number> {
  const out = defaults();
  try {
    const v = JSON.parse(raw) as Partial<Record<LuckZone, number>>;
    for (const z of LUCK_ZONES) {
      const n = v[z.id];
      if (typeof n === "number" && n >= 0 && n <= 100) out[z.id] = n;
    }
  } catch {
    /* nothing saved, or unreadable: keep the placeholders */
  }
  return out;
}

export function ShotLuck({ counts, games }: { counts: LuckCounts; games: number }) {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const base = useMemo(() => parse(raw), [raw]);
  const set = (z: LuckZone, value: string) => {
    const n = Number(value);
    if (value === "" || !Number.isFinite(n) || n < 0 || n > 100) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...base, [z]: n }));
    } catch {
      /* storage blocked: the placeholders stay */
    }
    listeners.forEach((l) => l());
  };

  const rows = LUCK_ZONES.map((z) => {
    const u = counts.us[z.id];
    const o = counts.opp[z.id];
    return { z, u, o, du: luckDelta(u, base[z.id], z.pts), dopp: luckDelta(o, base[z.id], z.pts) };
  });
  const ours = rows.reduce((a, r) => a + r.du, 0);
  const theirs = rows.reduce((a, r) => a + r.dopp, 0);
  const swing = ours - theirs;
  const total = rows.reduce((a, r) => a + r.u.a + r.o.a, 0);
  if (total === 0) return null;
  const per = (v: number) => (games > 0 ? v / games : v);

  return (
    <Section id="sh-luck" title="Shot luck" note="Makes against what a typical team makes from the same spots, field goals only.">
      <div className="panel">
        <dl className="facts" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          <div>
            <dd className={tone(ours)}>{sg1(per(ours))}</dd>
            <dt>Ours / game</dt>
            <small>points over baseline</small>
          </div>
          <div>
            <dd className={tone(-theirs)}>{sg1(per(theirs))}</dd>
            <dt>Theirs / game</dt>
            <small>points over baseline</small>
          </div>
          <div>
            <dd className={tone(swing)}>{sg1(per(swing))}</dd>
            <dt>Swing / game</dt>
            <small>{swing >= 0 ? "shots fell our way" : "shots fell theirs"}</small>
          </div>
        </dl>
        <div className="tbw">
          <table className="box">
            <thead>
              <tr>
                <th className="hd pl">Spot</th>
                <th className="hd">Baseline</th>
                <th className="hd">Us</th>
                <th className="hd">Pts</th>
                <th className="hd">Them</th>
                <th className="hd">Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ z, u, o, du, dopp }) => (
                <tr key={z.id}>
                  <td className="pl">{z.label}</td>
                  <td>
                    <label className="bl">
                      <span className="sr-only">{z.label} baseline percent</span>
                      <input type="number" inputMode="numeric" min={0} max={100} value={base[z.id]} onChange={(e) => set(z.id, e.target.value)} />%
                    </label>
                  </td>
                  <td>
                    {pc(u.m, u.a)} <span className="mute">{u.m}-{u.a}</span>
                  </td>
                  <td className={tone(du)}>{sg1(du)}</td>
                  <td>
                    {pc(o.m, o.a)} <span className="mute">{o.m}-{o.a}</span>
                  </td>
                  <td className={tone(-dopp)}>{sg1(dopp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="fn">
        Points are makes minus the baseline expectation, times the shot value. Opponent points in green mean they shot worse than the baseline, which is luck in our favour. The baselines are placeholders, not league data: set them to a number you trust. {total} shots counted
        {games > 0 ? ` across ${games} ${games === 1 ? "game" : "games"}` : ""}. Small samples swing a lot.
      </p>
    </Section>
  );
}
