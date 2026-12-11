import type { Closing } from "@/lib/stats/closing";
import { CLOSING_SEC } from "@/lib/stats/closing";
import { Jt } from "../season/jt";
import { sg, tone } from "../season/format";

const W = 360;
const H = 160;
const PAD = { l: 34, r: 12, t: 12, b: 44 };

const clock = (c: number) => `${Math.floor(c / 60)}:${String(Math.round(c % 60)).padStart(2, "0")}`;

/** Our lead through the last five minutes of the fourth quarter, with each turnover marked underneath. */
function Trace({ c, usName, oppName }: { c: Closing; usName: string; oppName: string }) {
  const pts: { c: number; m: number }[] = [{ c: CLOSING_SEC, m: c.leadStart }, ...c.trace.map((t) => ({ c: t.c, m: t.margin })), { c: 0, m: c.leadEnd }];
  const span = Math.max(6, ...pts.map((p) => Math.abs(p.m)));
  const r = Math.ceil(span / 2) * 2;
  const x = (s: number) => PAD.l + ((CLOSING_SEC - s) / CLOSING_SEC) * (W - PAD.l - PAD.r);
  const y = (m: number) => PAD.t + (1 - (m + r) / (2 * r)) * (H - PAD.t - PAD.b);
  let d = `M${x(pts[0].c)} ${y(pts[0].m)}`;
  for (let i = 1; i < pts.length; i++) d += ` H${x(pts[i].c)} V${y(pts[i].m)}`;
  const zero = y(0);
  const base = H - PAD.b;
  return (
    <svg className="fluid cl-trace" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Our lead through the last five minutes: ${sg(c.leadStart)} at 5:00, ${sg(c.leadEnd)} at the end of regulation`}>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={Math.max(0, zero - PAD.t)} className="ahead" />
      <rect x={PAD.l} y={zero} width={W - PAD.l - PAD.r} height={Math.max(0, base - zero)} className="behind" />
      {[r, 0, -r].map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={v === 0 ? "zero" : "gl"} />
          <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" className="ax">
            {v > 0 ? `+${v}` : v}
          </text>
        </g>
      ))}
      {[300, 240, 180, 120, 60, 0].map((s) => (
        <text key={s} x={x(s)} y={base + 13} textAnchor={s === 300 ? "start" : s === 0 ? "end" : "middle"} className="ax">
          {clock(s)}
        </text>
      ))}
      <path d={d} className="line" />
      {c.tovAt.map((t, i) => (
        <rect key={i} x={x(t.c) - 1.5} y={base + 20} width={3} height={6} className={t.side === 0 ? "tu" : "to"} />
      ))}
      <text x={PAD.l} y={H - 1} className="ax t">
        Turnovers: {usName} orange, {oppName} blue
      </text>
    </svg>
  );
}

export function ClosingSection({ c, usName, oppName }: { c: Closing; usName: string; oppName: string }) {
  const ftRows = c.players.filter((p) => p.ft.length > 0 || p.tov > 0);
  return (
    <>
      <dl className="facts" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
        <div>
          <dd className={tone(c.leadStart)}>{c.leadStart === 0 ? "Tied" : sg(c.leadStart)}</dd>
          <dt>At 5:00</dt>
        </div>
        <div>
          <dd className={tone(c.us.pts - c.opp.pts)}>
            {c.us.pts}-{c.opp.pts}
          </dd>
          <dt>Last five</dt>
        </div>
        <div>
          <dd className={tone(c.leadEnd)}>{c.leadEnd === 0 ? "Tied" : sg(c.leadEnd)}</dd>
          <dt>End of Q4</dt>
        </div>
        <div>
          <dd className={c.us.tov > c.opp.tov ? "neg" : c.us.tov < c.opp.tov ? "pos" : ""}>
            {c.us.tov}-{c.opp.tov}
          </dd>
          <dt>Turnovers</dt>
          <small>
            FT {c.us.ftm}-{c.us.fta}
          </small>
        </div>
      </dl>
      <div className="cl-grid">
      <div className="panel" style={{ padding: "8px 0 0" }}>
        <Trace c={c} usName={usName} oppName={oppName} />
      </div>
      {ftRows.length > 0 && (
        <div className="tbw">
          <table className="box">
            <thead>
              <tr>
                <th className="hd pl">Player</th>
                <th className="hd">TOV</th>
                <th className="hd">Free throws, in order</th>
              </tr>
            </thead>
            <tbody>
              {ftRows.map((p) => (
                <tr key={p.id}>
                  <td className="pl">
                    <Jt jersey={p.jersey} /> {p.name}
                  </td>
                  <td className={p.tov > 0 ? "neg" : ""}>{p.tov || "–"}</td>
                  <td>
                    {p.ft.length === 0 ? (
                      "–"
                    ) : (
                      <span className="ftdots" role="img" aria-label={`${p.ft.filter(Boolean).length} of ${p.ft.length} free throws made`}>
                        {p.ft.map((m, i) => (
                          <i key={i} className={m ? "m" : "x"} />
                        ))}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
      <p className="fn">The last five minutes of regulation. The line is our lead after each score; above the middle we are ahead. Filled dots are made free throws, hollow dots are misses.</p>
    </>
  );
}
