import Link from "next/link";
import type { ReactNode } from "react";
import type { ClosingSeason } from "@/lib/stats/closing";
import { USAGE_SMALL, type FtSplit, type Ledger, type Rematch, type UsageMap, usageNotes } from "@/lib/stats/extras";
import { Jt } from "./jt";
import { Section } from "./section";
import { c1, dlabel, pc, sg, side, tone } from "./format";

const gameLabel = (g: { location: "home" | "away" | "neutral" | null; opponent: string }) => `${side(g)} ${g.opponent}`;

// ---------------------------------------------------------------------------
// Closing time (season)
// ---------------------------------------------------------------------------

export function ClosingTime({ data, base }: { data: ClosingSeason; base: string }) {
  const { close, total } = data;
  if (close.length === 0) return null;
  const n = close.length;
  const diff = total.us.pts - total.opp.pts;
  return (
    <Section id="ov-cl" title="Closing time" note={`The last five minutes of the fourth quarter, in the ${n} ${n === 1 ? "game" : "games"} that were within 10 points when it began.`}>
      <div className="panel">
        <dl className="facts" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          <div>
            <dd className={tone(diff)}>
              {total.us.pts}-{total.opp.pts}
            </dd>
            <dt>Points, last five</dt>
            <small>us, then them</small>
          </div>
          <div>
            <dd className={total.us.tov > total.opp.tov ? "neg" : total.us.tov < total.opp.tov ? "pos" : ""}>
              {total.us.tov}-{total.opp.tov}
            </dd>
            <dt>Turnovers</dt>
            <small>us, then them</small>
          </div>
          <div>
            <dd>
              {total.us.ftm}-{total.us.fta}
            </dd>
            <dt>Free throws</dt>
            <small>{pc(total.us.ftm, total.us.fta)} made</small>
          </div>
        </dl>
        <div className="tbw">
          <table className="box">
            <thead>
              <tr>
                <th className="hd pl">Game</th>
                <th className="hd">At 5:00</th>
                <th className="hd">Last 5</th>
                <th className="hd">End of Q4</th>
                <th className="hd">TOV</th>
                <th className="hd">FT</th>
              </tr>
            </thead>
            <tbody>
              {close.map((c) => (
                <tr key={c.gameKey}>
                  <td className="pl">
                    <Link href={`${base}/games/${c.gameKey}#closing`}>
                      {gameLabel(c)} <span className="mute">{dlabel(c.date)}</span>
                    </Link>
                  </td>
                  <td className={tone(c.leadStart)}>{c.leadStart === 0 ? "Tied" : sg(c.leadStart)}</td>
                  <td>
                    {c.us.pts}-{c.opp.pts}
                  </td>
                  <td className={tone(c.leadEnd)}>{c.leadEnd === 0 ? "Tied" : sg(c.leadEnd)}</td>
                  <td>
                    {c.us.tov}-{c.opp.tov}
                  </td>
                  <td>
                    {c.us.ftm}-{c.us.fta}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="fn">Lead is ours: green is ahead, red is behind. Turnovers are us then them. Free throws are ours only. Overtime points are not counted.</p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Turnover ledger (season)
// ---------------------------------------------------------------------------

export function TurnoverLedger({ data, base }: { data: Ledger; base: string }) {
  if (data.rows.length === 0) return null;
  const net = data.ours - data.theirs;
  const b = data.behind;
  return (
    <Section id="ov-tv" title="Turnover ledger" note="Points scored off turnovers, in both directions.">
      <div className="panel">
        <dl className="facts" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          <div>
            <dd className="pos">{data.ours}</dd>
            <dt>Off their turnovers</dt>
            <small>{data.share === null ? "" : `${Math.round(data.share * 100)}% of our points`}</small>
          </div>
          <div>
            <dd className="neg">{data.theirs}</dd>
            <dt>Off ours</dt>
          </div>
          <div>
            <dd className={tone(net)}>{sg(net)}</dd>
            <dt>Net</dt>
          </div>
        </dl>
        <div className="tbw">
          <table className="box">
            <thead>
              <tr>
                <th className="hd pl">Game</th>
                <th className="hd">Our TOV</th>
                <th className="hd">They scored</th>
                <th className="hd">Their TOV</th>
                <th className="hd">We scored</th>
                <th className="hd">Net</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const d = r.ours - r.theirs;
                return (
                  <tr key={r.key}>
                    <td className="pl">
                      <Link href={`${base}/games/${r.key}`}>
                        {gameLabel(r)} <span className="mute">{dlabel(r.date)}</span>
                      </Link>
                    </td>
                    <td>{r.tovUs}</td>
                    <td className="neg">{r.theirs}</td>
                    <td>{r.tovOpp}</td>
                    <td className="pos">{r.ours}</td>
                    <td className={tone(d)}>{d === 0 ? "0" : sg(d)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="fn">
        Points on the possession after a turnover or steal, followed through the play-by-play.
        {b.n > 0 && ` In the ${b.n} ${b.n === 1 ? "game" : "games"} they scored more off our turnovers than we did off theirs, we went ${b.w}-${b.l}${b.t ? `-${b.t}` : ""}.`}
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// At the line (players tab)
// ---------------------------------------------------------------------------

export function AtTheLine({ data, base }: { data: FtSplit; base: string }) {
  if (data.total.a === 0) return null;
  const q4 = data.byQuarter.find((c) => c.label === "Q4");
  const early = data.early;
  const rate = (c: { m: number; a: number }) => (c.a ? c.m / c.a : null);
  const drop = q4 && early.a >= 10 && q4.a >= 10 ? (rate(early) as number) - (rate(q4) as number) : null;
  const shooters = data.byPlayer.filter((p) => p.a >= 5);
  return (
    <Section id="pl-ft" title="At the line" note="Free throws by quarter and by shooter.">
      <div className="panel">
        <dl className="facts" style={{ gridTemplateColumns: `repeat(${1 + Math.min(4, data.byQuarter.length)},1fr)` }}>
          <div>
            <dd>{pc(data.total.m, data.total.a)}</dd>
            <dt>Overall</dt>
            <small>
              {data.total.m}-{data.total.a}
            </small>
          </div>
          {data.byQuarter.slice(0, 4).map((c) => (
            <div key={c.label}>
              <dd className={c.label === "Q4" && drop !== null && drop >= 0.08 ? "neg" : ""}>{pc(c.m, c.a)}</dd>
              <dt>{c.label}</dt>
              <small>
                {c.m}-{c.a}
              </small>
            </div>
          ))}
        </dl>
        {shooters.length > 0 && (
          <div className="tbw">
            <table className="box">
              <thead>
                <tr>
                  <th className="hd pl">Shooter</th>
                  <th className="hd">FT</th>
                  <th className="hd">Att</th>
                  <th className="hd">%</th>
                </tr>
              </thead>
              <tbody>
                {shooters.map((p) => (
                  <tr key={p.id}>
                    <td className="pl">
                      <Link href={`${base}/players/${p.id}`} style={{ display: "inline-flex", alignItems: "center" }}>
                        <Jt jersey={p.jersey} />
                        {p.name}
                      </Link>
                    </td>
                    <td>{p.m}</td>
                    <td>{p.a}</td>
                    <td>{pc(p.m, p.a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="fn">
        {drop !== null && drop >= 0.08 ? `Fourth-quarter free throws fall to ${pc(q4!.m, q4!.a)} from ${pc(early.m, early.a)} in the first three quarters. ` : ""}
        Shooters with five or more attempts.
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Who should shoot (players tab)
// ---------------------------------------------------------------------------

const W = 360;
const H = 270;
const PAD = { l: 40, r: 14, t: 14, b: 38 };
const R = 9;

export function UsageScatter({ map, base }: { map: UsageMap; base: string }) {
  const maxShots = Math.max(...map.dots.map((d) => d.shots));
  const xmax = Math.max(20, Math.ceil(maxShots / 10) * 10);
  const ys = map.dots.map((d) => d.pps).concat(map.avg);
  const lo = Math.max(0, Math.floor((Math.min(...ys) - 0.1) * 5) / 5);
  const hi = Math.max(lo + 0.6, Math.ceil((Math.max(...ys) + 0.1) * 5) / 5);
  const x = (v: number) => PAD.l + (v / xmax) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const xstep = xmax > 60 ? 20 : 10;
  const xt: number[] = [];
  for (let v = 0; v <= xmax; v += xstep) xt.push(v);
  const yt: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += 0.2) yt.push(Math.round(v * 10) / 10);
  const notes = usageNotes(map);
  const dots = [...map.dots].sort((a, b) => b.shots - a.shots);
  return (
    <Section id="pl-us" title="Who should shoot" note="Shots taken against points per shot. Above the dashed line a player returns more than the team does.">
      <div className="panel scat-grid">
        <svg className="fluid scat" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Shots taken against points per shot, one dot per player">
          {yt.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="gl" />
              <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" className="ax">
                {v.toFixed(1)}
              </text>
            </g>
          ))}
          {xt.map((v) => (
            <text key={v} x={x(v)} y={H - PAD.b + 14} textAnchor="middle" className="ax">
              {v}
            </text>
          ))}
          <text x={(PAD.l + W - PAD.r) / 2} y={H - 6} textAnchor="middle" className="ax t">
            Shots taken
          </text>
          <text x={10} y={(PAD.t + H - PAD.b) / 2} textAnchor="middle" transform={`rotate(-90 10 ${(PAD.t + H - PAD.b) / 2})`} className="ax t">
            Points per shot
          </text>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(map.avg)} y2={y(map.avg)} className="avg" />
          <text x={W - PAD.r} y={y(map.avg) - 4} textAnchor="end" className="ax t">
            Team {map.avg.toFixed(2)}
          </text>
          {dots.map((d) => (
            <Link key={d.id} href={`${base}/players/${d.id}`} aria-label={`${d.name}, ${Math.round(d.shots)} shots, ${d.pps.toFixed(2)} points a shot`}>
              <circle cx={x(d.shots)} cy={y(d.pps)} r={R} className={d.shots < USAGE_SMALL ? "dot sm" : "dot"} />
              <text x={x(d.shots)} y={y(d.pps) + 3.5} textAnchor="middle" className={d.shots < USAGE_SMALL ? "jn sm" : "jn"}>
                {d.jersey}
              </text>
            </Link>
          ))}
        </svg>
        {notes.length > 0 && (
          <ul className="story">
            {notes.map((n) => (
              <li key={n.tag}>
                <b>{n.tag}</b>
                <span>{n.text}</span>
                <span />
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="fn">
        Shots are field goal attempts plus 0.44 of each free throw attempt. Points per shot is points divided by shots. Hollow dots have fewer than {USAGE_SMALL} shots. Tap a dot for the player.
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Played twice (games tab, folded away)
// ---------------------------------------------------------------------------

interface Row {
  label: string;
  get: (m: Rematch["meetings"][number]) => number | null;
  fmt: (v: number) => string;
  good: "high" | "low" | null;
}

const ROWS: Row[] = [
  { label: "Possessions", get: (m) => m.poss, fmt: (v) => c1(v), good: null },
  { label: "Our points per 100", get: (m) => m.ortg, fmt: (v) => c1(v), good: "high" },
  { label: "Their points per 100", get: (m) => m.drtg, fmt: (v) => c1(v), good: "low" },
  { label: "Our eFG%", get: (m) => (m.efg === null ? null : m.efg * 100), fmt: (v) => `${Math.round(v)}%`, good: "high" },
  { label: "Their eFG%", get: (m) => (m.oppEfg === null ? null : m.oppEfg * 100), fmt: (v) => `${Math.round(v)}%`, good: "low" },
  { label: "Our turnovers", get: (m) => m.tov, fmt: (v) => String(v), good: "low" },
  { label: "Their turnovers", get: (m) => m.oppTov, fmt: (v) => String(v), good: "high" },
  { label: "Points off our turnovers", get: (m) => m.oppPot, fmt: (v) => String(v), good: "low" },
  { label: "Points off theirs", get: (m) => m.pot, fmt: (v) => String(v), good: "high" },
  { label: "Our offensive rebounds", get: (m) => m.orb, fmt: (v) => String(v), good: "high" },
  { label: "Their offensive rebounds", get: (m) => m.oppOrb, fmt: (v) => String(v), good: "low" },
];

export function RematchCompare({ data, base }: { data: Rematch[]; base: string }) {
  if (data.length === 0) return null;
  return (
    <details className="more rematch" id="gm-re">
      <summary>Played more than once: compare</summary>
      {data.map((r) => {
        const two = r.meetings.length === 2;
        return (
          <div key={r.opponent} className="rm">
            <h3>{r.opponent}</h3>
            <div className="tbw">
              <table className="box">
                <thead>
                  <tr>
                    <th className="hd pl" />
                    {r.meetings.map((m) => (
                      <th key={m.key} className="hd">
                        <Link href={`${base}/games/${m.key}`}>
                          {side(m)} {dlabel(m.date)}
                        </Link>
                      </th>
                    ))}
                    {two && <th className="hd">Change</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="pl">Result</td>
                    {r.meetings.map((m) => (
                      <td key={m.key} className={m.result === "W" ? "pos" : m.result === "L" ? "neg" : ""}>
                        {m.result} {m.us}-{m.opp}
                        {m.overtime ? " OT" : ""}
                      </td>
                    ))}
                    {two && <td>{sgOf(r.meetings[1].us - r.meetings[1].opp - (r.meetings[0].us - r.meetings[0].opp))}</td>}
                  </tr>
                  <tr>
                    <td className="pl">Threes</td>
                    {r.meetings.map((m) => (
                      <td key={m.key}>
                        {m.tpm}-{m.tpa}
                      </td>
                    ))}
                    {two && <td />}
                  </tr>
                  <tr>
                    <td className="pl">Free throws</td>
                    {r.meetings.map((m) => (
                      <td key={m.key}>
                        {m.ftm}-{m.fta}
                      </td>
                    ))}
                    {two && <td />}
                  </tr>
                  {ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="pl">{row.label}</td>
                      {r.meetings.map((m) => {
                        const v = row.get(m);
                        return <td key={m.key}>{v === null ? "–" : row.fmt(v)}</td>;
                      })}
                      {two && <Delta row={row} a={row.get(r.meetings[0])} b={row.get(r.meetings[1])} />}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <p className="fn">Oldest game first. Change is the second game minus the first; green is better for us, red is worse.</p>
    </details>
  );
}

const sgOf = (v: number): ReactNode => <span className={tone(v)}>{v === 0 ? "0" : sg(v)}</span>;

function Delta({ row, a, b }: { row: Row; a: number | null; b: number | null }) {
  if (a === null || b === null) return <td>–</td>;
  const d = b - a;
  const shown = row.fmt(Math.abs(d));
  if (shown === "0" || shown === "0%" || shown === "0.0") return <td>0</td>;
  const good = row.good === null ? 0 : row.good === "high" ? d : -d;
  return (
    <td className={tone(good)}>
      {d > 0 ? "+" : "−"}
      {shown}
    </td>
  );
}
