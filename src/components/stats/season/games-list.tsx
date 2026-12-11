"use client";

import Link from "next/link";
import { useState } from "react";
import { GameRowBody, type GameSummary } from "./game-row";
import { clamp, firstWord, mins, sg, teamLine, tint, tone } from "./format";

/** Every game, collapsed. Tap a row for its line score and what happened; the game page is one tap further. */
export function GamesList({ games, base, teamName }: { games: GameSummary[]; base: string; teamName: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="panel">
      {games.map((g) => {
        const on = open === g.key;
        return (
          <div key={g.key}>
            <button type="button" className="grow" aria-pressed={on} aria-expanded={on} onClick={() => setOpen(on ? null : g.key)}>
              <GameRowBody g={g} />
            </button>
            {on && <Detail g={g} base={base} teamName={teamName} />}
          </div>
        );
      })}
    </div>
  );
}

function Detail({ g, base, teamName }: { g: GameSummary; base: string; teamName: string }) {
  const periods = g.qus.map((_, i) => (i < 4 ? `Q${i + 1}` : `OT${i - 3}`));
  const opp = firstWord(g.opponent);
  const margin = g.us - g.opp;
  const t = g.team;
  const o = g.oppTeam;
  const fact = (v: string | number, label: string) => (
    <div>
      <dd>{v}</dd>
      <dt>{label}</dt>
    </div>
  );
  return (
    <div className="gdet">
      <div className="lsw" style={{ marginTop: 12 }}>
        <table className="ls">
          <thead>
            <tr>
              <th />
              {periods.map((p) => (
                <th key={p}>{p}</th>
              ))}
              <th>Final</th>
            </tr>
          </thead>
          <tbody>
            <tr className="us">
              <th>
                <i style={{ background: "var(--us)" }} />
                {teamName}
              </th>
              {g.qus.map((v, i) => (
                <td key={i} className="lo">
                  {v}
                </td>
              ))}
              <td className="fin" style={{ color: "var(--us-ink)" }}>
                {g.us}
              </td>
            </tr>
            <tr className="them">
              <th>
                <i style={{ background: "var(--them)" }} />
                {opp}
              </th>
              {g.qopp.map((v, i) => (
                <td key={i} className="lo">
                  {v}
                </td>
              ))}
              <td className="fin" style={{ color: "var(--them-ink)" }}>
                {g.opp}
              </td>
            </tr>
            <tr className="mg">
              <th>Margin</th>
              {g.qus.map((v, i) => {
                const d = v - g.qopp[i];
                return (
                  <td key={i} style={tint(clamp(d, -8, 8), 8)}>
                    {sg(d)}
                  </td>
                );
              })}
              <td className={tone(margin)}>{sg(margin)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <dl className="facts" style={{ marginTop: 12 }}>
        {fact(g.biggestLead.us, "Biggest lead")}
        {fact(g.biggestLead.opp, "Biggest deficit")}
        {fact(g.leadChanges, "Lead changes")}
        {g.timeAhead ? fact(mins(g.timeAhead.us), "Time ahead") : fact(g.kills.length, "Kill shots")}
      </dl>
      <p className="fn" style={{ marginTop: 10 }}>
        <b style={{ color: "var(--us-ink)" }}>{teamName}</b> {teamLine(t)} · {t.oreb + t.dreb} reb · {t.tov} tov
        <br />
        <b style={{ color: "var(--them-ink)" }}>{opp}</b> {teamLine(o)} · {o.oreb + o.dreb} reb · {o.tov} tov
      </p>
      {g.kills.length > 0 && (
        <p className="fn">
          {g.kills.map((k, i) => (
            <span key={i}>
              {i ? " · " : ""}
              {k.side ? opp : teamName} {k.pts}-0 in {k.when}
            </span>
          ))}
        </p>
      )}
      <div className="cta">
        <Link href={`${base}/games/${g.key}`} className="btn link">
          Open this game
        </Link>
        <div className="flowchips">
          <Link href={`${base}/games/${g.key}#why`}>What drove it</Link>
          <Link href={`${base}/games/${g.key}#team`}>Team numbers</Link>
          <Link href={`${base}/games/${g.key}#box`}>Box score</Link>
          <Link href={`${base}/games/${g.key}#flow`}>Game flow</Link>
          {g.hasClosing && <Link href={`${base}/games/${g.key}#closing`}>Closing</Link>}
          <Link href={`${base}/games/${g.key}#shots`}>Shots</Link>
        </div>
      </div>
      {!g.timed && <p className="fn">This game was tracked without a clock, so it has no minutes, plus-minus, lineups, rotation or dry spells.</p>}
    </div>
  );
}
