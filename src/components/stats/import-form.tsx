"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { analyzeGame } from "@/lib/stats/game";
import { dateFromFilename } from "@/lib/stats/parse";
import { matchRoster, type RosterEntry } from "@/lib/stats/roster-match";
import { parseUpload } from "@/lib/stats/store";
import { checkAgainstBox } from "@/lib/stats/validate";
import { importGameAction } from "@/app/actions/stats";
import { addRosterPlayer } from "@/app/actions/team";
import { Button } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { FormError, Input } from "@/components/ui/field";
import { Segmented } from "./chips";

type Loc = "home" | "away" | "neutral";

const isPbp = (name: string, text: string) => /play-by-play/i.test(name) || /"?stat"?,"?created_at"?/.test(text.slice(0, 400));

/** Pick the EasyStats export files, preview what was read, then save. */
export function ImportForm({ teamId, roster }: { teamId: string; roster: RosterEntry[] }) {
  const router = useRouter();
  const [pbp, setPbp] = useState<{ name: string; text: string } | null>(null);
  const [box, setBox] = useState<{ name: string; text: string } | null>(null);
  const [date, setDate] = useState("");
  const [opponent, setOpponent] = useState("");
  const [location, setLocation] = useState<Loc>("home");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [pending, start] = useTransition();

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    for (const f of Array.from(files)) {
      const text = await f.text();
      if (!/\.csv$/i.test(f.name)) continue;
      if (isPbp(f.name, text)) {
        setPbp({ name: f.name, text });
        const d = dateFromFilename(f.name);
        if (d) setDate(d);
      } else if (/box/i.test(f.name) || /^"?\s*player"?,/.test(text)) {
        setBox({ name: f.name, text });
      }
    }
  };

  const parsed = useMemo(() => (pbp ? parseUpload({ pbpCsv: pbp.text, boxCsv: box?.text ?? null, date: date || null, opponent: opponent || null }) : null), [pbp, box, date, opponent]);
  const analysis = useMemo(() => (parsed?.ok ? analyzeGame(parsed.log, { key: "preview", box: parsed.box }) : null), [parsed]);
  const check = useMemo(() => (analysis && parsed?.ok ? checkAgainstBox(analysis, parsed.box) : null), [analysis, parsed]);
  const matches = useMemo(() => (parsed?.ok ? matchRoster(parsed.log.players, roster) : []), [parsed, roster]);
  const unmatched = matches.filter((m) => !m.member && !added.includes(m.player.id));

  const addPlayer = (id: string) => {
    const m = matches.find((x) => x.player.id === id);
    if (!m) return;
    start(async () => {
      const res = await addRosterPlayer(teamId, { rosterName: m.player.name, jerseyNumber: m.player.jersey });
      if (res?.error) setError(res.error);
      else setAdded((a) => [...a, id]);
    });
  };

  const save = () => {
    if (!pbp) return;
    setError(null);
    start(async () => {
      const res = await importGameAction(teamId, { pbpCsv: pbp.text, boxCsv: box?.text ?? null, date: date || null, opponent: opponent || null, location });
      if (res.error) setError(res.error);
      else if (res.id) router.push(`/teams/${teamId}/stats/games/${res.id}`);
    });
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <Eyebrow>1. Choose the files</Eyebrow>
        <p className="text-sm text-foreground-dim">
          From EasyStats, export a game as <b>play-by-play</b> (required) and <b>box scores</b> (optional, double-checks the numbers and supplies minutes when the game has no clock). Pick both CSV files at once.
        </p>
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-raised px-4 py-5 text-center transition-colors hover:border-accent">
          <span className="text-sm font-extrabold uppercase tracking-[0.1em] text-foreground">Choose CSV files</span>
          <span className="text-xs text-foreground-mute">play-by-play and box-scores</span>
          <input type="file" accept=".csv,text/csv" multiple className="sr-only" onChange={(e) => void onFiles(e.target.files)} />
        </label>
        <ul className="space-y-1 text-xs font-semibold text-foreground-dim">
          <li>{pbp ? `Play-by-play: ${pbp.name}` : "Play-by-play: not chosen yet"}</li>
          <li>{box ? `Box score: ${box.name}` : "Box score: none (optional)"}</li>
        </ul>
      </Card>

      {parsed && !parsed.ok && <FormError>{parsed.error}</FormError>}

      {parsed?.ok && analysis && (
        <>
          <Card className="space-y-3 p-4">
            <Eyebrow>2. Check the details</Eyebrow>
            <p className="font-display text-3xl uppercase leading-none text-foreground tabular-nums">
              {analysis.us}-{analysis.opp} <span className="text-base">{analysis.result === "W" ? "win" : analysis.result === "L" ? "loss" : "tie"}</span>
            </p>
            <p className="text-xs text-foreground-dim">
              {parsed.log.players.length} players, {parsed.log.events.length} events, {analysis.shots.length} shots with locations
              {analysis.log.hasClock ? "" : analysis.timed ? ". No game clock was tracked, so charts follow the order of events. Minutes come from the box score." : ". No game clock was tracked, so charts follow the order of events, and there are no minutes without the box score."}
            </p>
            {check && check.checked > 0 && (
              <p className={`text-xs font-semibold ${check.problems.length ? "text-danger" : "text-data-positive"}`}>
                {check.problems.length ? `Differs from the box score: ${check.problems.slice(0, 3).join("; ")}` : `Matches the box score on all ${check.checked} numbers.`}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-foreground-mute">
                Opponent
                <Input value={opponent} placeholder={parsed.log.opponent} onChange={(e) => setOpponent(e.target.value)} />
              </label>
              <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-foreground-mute">
                Game date
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            </div>
            <Segmented<Loc>
              label="Where"
              value={location}
              onChange={setLocation}
              options={[
                { value: "home", label: "Home" },
                { value: "away", label: "Away" },
                { value: "neutral", label: "Neutral" },
              ]}
            />
            <p className="text-xs text-foreground-mute">If the date is within two days of a scheduled game against this opponent, the stats link to it and fill in the final score.</p>
          </Card>

          <Card className="space-y-2 p-4">
            <Eyebrow>3. Roster</Eyebrow>
            {matches.length === 0 ? null : (
              <ul className="divide-y divide-line">
                {matches.map((m) => {
                  const wasAdded = added.includes(m.player.id);
                  return (
                    <li key={m.player.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="font-bold text-foreground">
                        #{m.player.jersey} {m.player.name}
                      </span>
                      {m.member || wasAdded ? (
                        <span className="text-xs font-semibold text-data-positive">{wasAdded ? "Added to roster" : `On roster as ${m.member?.name}`}</span>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => addPlayer(m.player.id)}>
                          Add to roster
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {unmatched.length > 0 && <p className="text-xs text-foreground-mute">Players who are not on the roster still appear in the stats. Adding them just puts them on your roster too.</p>}
          </Card>

          <Button size="lg" block disabled={pending} onClick={save}>
            {pending ? "Saving..." : "Save game stats"}
          </Button>
        </>
      )}
      {error && <FormError>{error}</FormError>}
      <p className="text-center text-xs text-foreground-mute">
        Importing the same game twice is safe: it is recognised and not duplicated, and a game imported before entry times were kept picks them up (Game film uses them). <Link href={`/teams/${teamId}/stats`} className="underline">Back to stats</Link>
      </p>
    </div>
  );
}
