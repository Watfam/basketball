import type { Trend } from "@/lib/stats/meeting";
import { fmtDate } from "../ui";

const H = 190;
const TOP = 22;
const BASE = H - 38;
const COL = 46;

const short = (s: string) => (s.length > 8 ? `${s.slice(0, 7)}.` : s);

/** One bar per game he played, a three-game rolling line over them and a dashed line at his average for the stretch. */
export function TrendChart({ trend }: { trend: Trend }) {
  const { def, points, average, rolling } = trend;
  const pctKind = def.kind === "pct";
  const vals = points.map((p) => p.value ?? 0);
  const top = pctKind ? 1 : Math.max(4, Math.ceil(Math.max(...vals, average ?? 0) * 1.15));
  const W = Math.max(320, points.length * COL + 24);
  const y = (v: number) => BASE - (v / top) * (BASE - TOP);
  const x = (i: number) => 12 + i * COL + COL / 2;
  const show = (v: number) => (pctKind ? `${Math.round(v * 100)}` : Number.isInteger(v) ? String(v) : v.toFixed(1));
  const roll = rolling.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })).filter((p): p is { x: number; y: number } => p !== null);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: W }} className="block h-auto w-full" role="img" aria-label={`${def.label} in each game`}>
        <line x1={0} x2={W} y1={BASE} y2={BASE} style={{ stroke: "var(--line-strong)" }} />
        {average !== null && (
          <g>
            <line x1={0} x2={W} y1={y(average)} y2={y(average)} strokeDasharray="4 4" style={{ stroke: "var(--foreground-mute)" }} />
            <text x={W - 4} y={y(average) - 4} textAnchor="end" fontSize={10} fontWeight={700} style={{ fill: "var(--foreground-mute)" }}>
              avg {pctKind ? `${Math.round(average * 100)}%` : average.toFixed(1)}
            </text>
          </g>
        )}
        {points.map((p, i) => {
          const h = p.value === null ? 0 : BASE - y(p.value);
          return (
            <g key={p.key}>
              {p.value === null ? (
                <text x={x(i)} y={BASE - 6} textAnchor="middle" fontSize={11} style={{ fill: "var(--foreground-mute)" }}>
                  –
                </text>
              ) : (
                <>
                  <rect x={x(i) - 13} y={BASE - h} width={26} height={Math.max(h, 1)} rx={3} style={{ fill: "var(--accent)" }} opacity={0.82} />
                  <text x={x(i)} y={BASE - h - 5} textAnchor="middle" fontSize={11} fontWeight={800} style={{ fill: "var(--foreground)" }}>
                    {show(p.value)}
                  </text>
                </>
              )}
              <text x={x(i)} y={BASE + 13} textAnchor="middle" fontSize={9.5} fontWeight={700} style={{ fill: "var(--foreground-dim)" }}>
                {short(p.opponent)}
              </text>
              <text x={x(i)} y={BASE + 25} textAnchor="middle" fontSize={9} style={{ fill: "var(--foreground-mute)" }}>
                {fmtDate(p.date)}
              </text>
              <text x={x(i)} y={BASE + 36} textAnchor="middle" fontSize={9} fontWeight={800} style={{ fill: p.result === "W" ? "var(--data-positive)" : p.result === "L" ? "var(--danger)" : "var(--foreground-mute)" }}>
                {p.result}
              </text>
            </g>
          );
        })}
        {roll.length > 1 && (
          <g>
            <polyline points={roll.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: "var(--foreground)" }} />
            {roll.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={2.6} style={{ fill: "var(--surface)", stroke: "var(--foreground)" }} strokeWidth={1.6} />
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}
