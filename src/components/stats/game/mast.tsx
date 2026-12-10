"use client";

import { memo } from "react";
import type { PeriodId } from "@/lib/stats/periods";
import { Term } from "../term";
import { sg, tint } from "../season/format";
import { mmss, type GameModel } from "./model";

/** Scoreboard: the line score doubles as the period picker, then how it was decided and four facts. */
export const Mast = memo(function Mast({ m, selId, onPeriod }: { m: GameModel; selId: PeriodId | null; onPeriod: (id: PeriodId) => void }) {
  const { data, perList } = m;
  const { usName, oppName, facts } = data;
  return (
    <section className="mast">
      <div className="top">
        <p className="eyebrow">{data.eyebrow}</p>
        {data.trust && <p className={`trust${data.trust.ok ? "" : " neg"}`}>{data.trust.text}</p>}
      </div>
      <div className="lsw">
        <table className="ls">
          <caption className="sr-only">Line score. Choose a period to read the game through it.</caption>
          <thead>
            <tr>
              <th scope="col" />
              {perList.map((p) => (
                <th key={p.id} scope="col" className={selId === p.id ? "on" : undefined}>
                  <button type="button" aria-pressed={selId === p.id} onClick={() => onPeriod(p.id)}>
                    {p.id === "all" ? "Final" : p.short}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="us">
              <th scope="row">
                <i style={{ background: "var(--us)" }} />
                {usName}
              </th>
              {perList.map((p) => (
                <td key={p.id} className={`${p.id === "all" ? "fin" : p.id === "h1" || p.id === "h2" ? "lo" : ""}${selId === p.id ? " on" : ""}`}>
                  {p.ws.us.pts}
                </td>
              ))}
            </tr>
            <tr className="them">
              <th scope="row">
                <i style={{ background: "var(--them)" }} />
                {oppName}
              </th>
              {perList.map((p) => (
                <td key={p.id} className={`${p.id === "all" ? "fin" : p.id === "h1" || p.id === "h2" ? "lo" : ""}${selId === p.id ? " on" : ""}`}>
                  {p.ws.opp.pts}
                </td>
              ))}
            </tr>
            <tr className="mg">
              <th scope="row">Margin</th>
              {perList.map((p) => {
                const d = p.ws.us.pts - p.ws.opp.pts;
                return (
                  <td key={p.id} className={selId === p.id ? "on" : undefined} style={tint(d, p.id === "all" || p.id === "h1" || p.id === "h2" ? 16 : 9)}>
                    {sg(d)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {m.story.length > 0 && (
        <ul className="story">
          {m.story.map(([k, v]) => (
            <li key={k}>
              <b>{k}</b>
              <span>{v}</span>
            </li>
          ))}
        </ul>
      )}
      {data.note && <p className="fn">{data.note}</p>}
      <dl className="facts" style={{ marginTop: 16 }}>
        <div>
          <dd>{sg(facts.biggestLead.us)}</dd>
          <dt>Biggest lead</dt>
          <small>
            {oppName} {facts.biggestLead.opp}
          </small>
        </div>
        <div>
          <dd>{facts.leadChanges}</dd>
          <dt>Lead changes</dt>
          <small>{facts.ties} ties</small>
        </div>
        <div>
          <dd>{facts.timeAhead ? mmss(facts.timeAhead.us) : "–"}</dd>
          <dt>Time ahead</dt>
          <small>{facts.timeAhead ? `${oppName} ${mmss(facts.timeAhead.opp)}` : "Needs a game clock"}</small>
        </div>
        <div>
          <dd>{facts.kills.us + facts.kills.opp}</dd>
          <dt>
            <Term k="killshot">Kill shots</Term>
          </dt>
          <small>
            {facts.killShot}+ straight: {usName} {facts.kills.us}, {oppName} {facts.kills.opp}
          </small>
        </div>
      </dl>
    </section>
  );
});
