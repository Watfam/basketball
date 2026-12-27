"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestTagsAction, saveTagsAction } from "@/app/actions/game-film";
import { CourtLines, VISIBLE } from "@/components/stats/shot-chart";
import { Button } from "@/components/ui/button";
import { cardClass, Eyebrow } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { clock, placeMoment, type Anchor, type Moment, type ShotMoment } from "@/lib/film/clips";
import type { TagStatus } from "@/lib/film/store";
import { ACTIONS, accuracy, byDefense, confirmTag, DEFENSES, editTag, report, upsertTag, verdict, withGuesses, type Guess, type Tag } from "@/lib/film/tags";
import type { FilmPlayerInfo } from "./film-room";

interface Props {
  teamId: string;
  gameId: string;
  shots: ShotMoment[];
  shotClock: Record<number, { at: number; spread: number }>;
  moments: Moment[];
  anchors: Anchor[];
  players: FilmPlayerInfo[];
  stored: Tag[];
  results: (Guess & { n: number })[];
  status: TagStatus;
  error: string | null;
  finishedAt: string | null;
  notReady: boolean;
  onPlay: (clips: { start: number; end: number }[], i: number) => void;
}

type Shown = "all" | "check" | "made" | "missed";

const PRE = 8;
const POST = 3;

const chip = (on: boolean) =>
  cx(
    "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-xs font-extrabold uppercase tracking-[0.08em] transition-colors",
    on ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-foreground-dim hover:border-accent",
  );

export function Breakdown({ teamId, gameId, shots, shotClock, moments, anchors, players, stored, results, status, error, finishedAt, notReady, onPlay }: Props) {
  const router = useRouter();
  const [reviewed, setReviewed] = useState<Tag[]>(stored.filter((t) => t.reviewed));
  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState<Shown>("all");
  const [defFilter, setDefFilter] = useState<string | null>(null);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | string>("idle");
  const [ask, setAsk] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const tags = useMemo(() => withGuesses(reviewed, results), [reviewed, results]);
  const tagOf = useMemo(() => new Map(tags.map((t) => [t.n, t])), [tags]);

  // A position a person pinned wins; then the scoreboard clock, which reaches misses too; then an automatic anchor; then an estimate from the plays around it.
  const placed = useMemo(() => {
    const out = new Map<number, { at: number; exact: boolean; start: number; end: number }>();
    for (const s of shots) {
      const mine = anchors.find((a) => a.n === s.n);
      const clk = shotClock[s.n];
      let at: number | null;
      let exact = true;
      let spread = 0;
      if (mine && !mine.auto) at = mine.at;
      else if (clk) {
        at = clk.at;
        spread = clk.spread;
      } else if (mine) at = mine.at;
      else {
        at = placeMoment(moments, anchors, s);
        exact = false;
      }
      if (at !== null) out.set(s.n, { at, exact, start: Math.max(0, Math.floor(at - PRE)), end: Math.ceil(at + POST + spread) });
    }
    return out;
  }, [shots, shotClock, moments, anchors]);

  const acc = accuracy(tags);
  const found = useMemo(() => report(shots, tags), [shots, tags]);
  const defs = useMemo(() => byDefense(shots, tags), [shots, tags]);
  const made = shots.filter((s) => s.made).length;
  const tagged = tags.filter((t) => t.action || t.defense).length;

  const visible = shots.filter((s) => {
    const t = tagOf.get(s.n);
    if (shown === "made" && !s.made) return false;
    if (shown === "missed" && s.made) return false;
    if (shown === "check" && !(t && !t.reviewed)) return false;
    if (defFilter && t?.defense !== defFilter) return false;
    return true;
  });
  const shot = shots.find((s) => s.n === picked) ?? visible[0] ?? null;
  const tag = shot ? tagOf.get(shot.n) ?? null : null;

  const running = status === "queued" || status === "working";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 8000);
    return () => clearInterval(t);
  }, [running, router]);

  function persist(next: Tag[]) {
    setReviewed(next);
    setSave("saving");
    pending.current++;
    chain.current = chain.current.then(async () => {
      const res = await saveTagsAction(teamId, gameId, next);
      pending.current--;
      if (res.error) setSave(res.error);
      else if (pending.current === 0) setSave("saved");
    });
  }

  function change(next: Tag) {
    persist(upsertTag(reviewed, next));
  }

  const base = (s: ShotMoment): Tag => tagOf.get(s.n) ?? { n: s.n, action: null, defense: null, ai: null, reviewed: false };

  function nextToCheck(from: number): number | null {
    const open = shots.filter((s) => {
      const t = tagOf.get(s.n);
      return t && !t.reviewed && s.n !== from;
    });
    return (open.find((s) => s.n > from) ?? open[0])?.n ?? null;
  }

  function right(s: ShotMoment) {
    change(confirmTag(base(s)));
    const nx = nextToCheck(s.n);
    if (nx !== null) {
      setPicked(nx);
      play(nx);
    }
  }

  function play(n: number) {
    const p = placed.get(n);
    if (p) onPlay([{ start: p.start, end: p.end }], 0);
  }

  function playMany(ns: number[]) {
    const list = ns.map((n) => placed.get(n)).filter((p): p is NonNullable<typeof p> => !!p).sort((a, b) => a.at - b.at);
    if (list.length) onPlay(list.map((p) => ({ start: p.start, end: p.end })), 0);
  }

  function pick(n: number) {
    setPicked(n);
    play(n);
  }

  function askForTags() {
    setAsk(null);
    const open = shots.filter((s) => !reviewed.some((t) => t.n === s.n) && placed.has(s.n));
    const windows = open.map((s) => ({
      n: s.n,
      start: placed.get(s.n)!.start,
      end: placed.get(s.n)!.end,
      hint: `${who(s.playerId)}, a ${s.made ? "made" : "missed"} ${s.three ? "three-pointer" : "two-pointer"} in ${s.when.split(" ")[0]}`,
    }));
    startBusy(async () => {
      const res = await requestTagsAction(teamId, gameId, windows);
      if (res.error) setAsk({ ok: false, text: res.error });
      else {
        setAsk({ ok: true, text: `Sent ${windows.length} shot${windows.length === 1 ? "" : "s"} to the film worker.` });
        router.refresh();
      }
    });
  }

  const who = (id: string) => {
    const p = byId.get(id);
    return p ? `#${p.jersey} ${p.name}` : "Player";
  };

  if (notReady) {
    return <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">Shot breakdown needs a database update (migration 0048) that has not been run yet. Run it in the Supabase SQL editor and this fills in.</p>;
  }

  if (shots.length === 0) {
    return <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">There is no play-by-play for this game yet, so there are no shots to break down.</p>;
  }

  const placedCount = shots.filter((s) => placed.has(s.n)).length;
  const saveText = save === "saving" ? "Saving…" : save === "saved" ? "Saved" : save === "idle" ? "" : save;

  return (
    <section className="space-y-3">
      <div className={cx(cardClass, "space-y-3 p-4")}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <Eyebrow>Shot by shot</Eyebrow>
            <p className="text-sm text-foreground-dim">
              {shots.length} shots, {made} made · {tagged} tagged{acc.open > 0 ? ` · ${acc.open} to check` : ""}
            </p>
          </div>
          <Button size="sm" variant="secondary" className="shrink-0 whitespace-nowrap" disabled={busy || running || placedCount === 0} onClick={askForTags}>
            {running ? "Working…" : busy ? "Sending…" : status === "done" ? "Tag again" : "Ask for tags"}
          </Button>
        </div>
        {placedCount === 0 && <p className="text-xs text-foreground-dim">Line up some plays with the video first (the Line it up tab). Each shot is tagged by watching the few seconds around it.</p>}
        {running && (
          <p role="status" className="text-xs font-semibold text-foreground">
            {status === "working" ? "The film worker is watching the shots now." : "Waiting for the film worker on the Mac to start."} This can take a few minutes; you can tag by hand meanwhile.
          </p>
        )}
        {status === "failed" && (
          <p role="alert" className="text-xs font-semibold text-danger">
            The tagging did not finish. {error ?? ""}
          </p>
        )}
        {status === "done" && finishedAt && !running && <p className="text-xs text-foreground-dim">Last tagged {new Date(finishedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. The tags are a first guess; check each one.</p>}
        {ask && (
          <p role={ask.ok ? "status" : "alert"} className={cx("text-xs font-semibold", ask.ok ? "text-foreground" : "text-danger")}>
            {ask.text}
          </p>
        )}
        {tags.some((t) => t.ai) && <Meter acc={acc} />}
      </div>

      {shot ? (
        <div className={cx(cardClass, "space-y-3 p-4")}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground">
                {who(shot.playerId)} <span className="font-semibold text-foreground-mute">· {shot.when}</span>
              </p>
              <p className={cx("text-xs font-semibold", shot.made ? "text-[var(--data-positive)]" : "text-danger")}>{shot.label}</p>
              {placed.get(shot.n) ? (
                <p className="text-xs text-foreground-mute">
                  {placed.get(shot.n)!.exact ? "Lined up" : "Estimated"} · {clock(placed.get(shot.n)!.start)} to {clock(placed.get(shot.n)!.end)}
                </p>
              ) : (
                <p className="text-xs text-foreground-mute">Not placed in the video yet.</p>
              )}
            </div>
            <Button size="sm" variant="secondary" disabled={!placed.has(shot.n)} onClick={() => play(shot.n)}>
              Play
            </Button>
          </div>

          {tag?.ai && !tag.reviewed && (
            <div className="space-y-2 rounded-lg bg-accent/5 p-3">
              <p className="text-xs text-foreground-dim">
                AI guessed the action: <b className="text-foreground">{tag.ai.action ?? "none"}</b>
              </p>
              <Button size="sm" onClick={() => right(shot)}>
                Right, next
              </Button>
            </div>
          )}
          {tag && tag.reviewed && <p className="text-xs font-bold text-[var(--data-positive)]">{verdict(tag) === "right" ? "You confirmed the AI's guess." : verdict(tag) === "fixed" ? "You fixed the AI's guess." : "Tagged by you."}</p>}

          <Pick label="What was the action" options={ACTIONS.map((a) => ({ id: a }))} value={tag?.action ?? null} ai={tag?.ai?.action ?? null} onPick={(v) => change(editTag(base(shot), "action", v))} />
          <Pick label="What defense was it against" options={DEFENSES.map((d) => ({ id: d.id }))} value={tag?.defense ?? null} ai={null} onPick={(v) => change(editTag(base(shot), "defense", v))} />
        </div>
      ) : (
        <p className="rounded-xl border border-line bg-surface p-4 text-center text-sm text-foreground-mute">No shots match those filters.</p>
      )}

      <div className={cx(cardClass, "space-y-3 p-4")}>
      <div className="space-y-2">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
          {(
            [
              ["all", "All shots"],
              ...(tags.some((t) => t.ai) ? ([["check", "To check"]] as [Shown, string][]) : []),
              ["made", "Made"],
              ["missed", "Missed"],
            ] as [Shown, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" className={chip(shown === k)} aria-pressed={shown === k} onClick={() => setShown(k)}>
              {label}
            </button>
          ))}
        </div>
        {defs.length > 0 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
            <button type="button" className={chip(defFilter === null)} aria-pressed={defFilter === null} onClick={() => setDefFilter(null)}>
              Any defense
            </button>
            {defs.map((d) => (
              <button key={d.label} type="button" className={chip(defFilter === d.label)} aria-pressed={defFilter === d.label} onClick={() => setDefFilter(defFilter === d.label ? null : d.label)}>
                {d.label} · {d.made}/{d.att}
              </button>
            ))}
          </div>
        )}
      </div>

      <svg viewBox={`-1 -1 52 ${VISIBLE + 2}`} className="mx-auto block w-full max-w-sm select-none rounded-xl bg-raised" role="img" aria-label={`Shot map, ${visible.length} shots`}>
        <CourtLines />
        {shots.map((s) => {
          if (s.x === null || s.y === null) return null;
          const on = visible.some((v) => v.n === s.n);
          const sel = shot?.n === s.n;
          const t = tagOf.get(s.n);
          return (
            <g key={s.n} opacity={on ? 1 : 0.18} onClick={() => on && pick(s.n)} style={{ cursor: on ? "pointer" : "default" }}>
              <circle cx={s.x} cy={s.y} r={2.2} fill="transparent" />
              {sel && <circle cx={s.x} cy={s.y} r={2} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={0.5} />}
              {s.made ? (
                <circle cx={s.x} cy={s.y} r={1} style={{ fill: "var(--data-positive)", stroke: "var(--surface)" }} strokeWidth={0.2} />
              ) : (
                <path d={`M${s.x - 0.8},${s.y - 0.8}l1.6,1.6m0,-1.6l-1.6,1.6`} style={{ stroke: "var(--danger)" }} strokeWidth={0.5} strokeLinecap="round" />
              )}
              {t && !t.reviewed && <circle cx={s.x + 1.2} cy={s.y - 1.2} r={0.45} style={{ fill: "var(--accent)" }} />}
              <title>{`${who(s.playerId)} · ${s.when} · ${s.label}`}</title>
            </g>
          );
        })}
      </svg>
      <p className="text-xs text-foreground-mute">Green dots are makes, red crosses are misses{tags.some((t) => t.ai && !t.reviewed) ? ". A small orange dot means the AI has guessed and you have not checked it" : ""}. Tap one to review it.</p>
      </div>

      {found.length > 0 && (
        <div className={cx(cardClass, "space-y-2 p-4")}>
          <Eyebrow>What the tags say</Eyebrow>
          <p className="text-xs text-foreground-dim">Worked out from {tagged} tagged shot{tagged === 1 ? "" : "s"}{acc.open > 0 ? `; ${acc.open} still unchecked, so treat this as a draft` : ""}.</p>
          <ul className="space-y-2">
            {found.map((f) => (
              <li key={f.text} className="flex items-start justify-between gap-3 text-sm text-foreground">
                <span>{f.text}</span>
                <button type="button" className="min-h-9 shrink-0 text-xs font-extrabold uppercase tracking-[0.1em] text-accent underline" onClick={() => playMany(f.ns)}>
                  Watch
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {visible.map((s) => {
          const t = tagOf.get(s.n);
          return (
            <li key={s.n}>
              <button type="button" onClick={() => pick(s.n)} className={cx("flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left", shot?.n === s.n && "bg-accent/5")}>
                <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", s.made ? "bg-[var(--data-positive)]" : "bg-danger")} aria-label={s.made ? "Made" : "Missed"} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-foreground">
                    {who(s.playerId)} <span className="text-xs font-semibold text-foreground-mute">{s.when}</span>
                  </span>
                  <span className="block truncate text-xs text-foreground-dim">{t && (t.action || t.defense) ? [t.action, t.defense].filter(Boolean).join(" · ") : "Not tagged"}</span>
                </span>
                {t && !t.reviewed && <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-accent">Check</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className={cx("text-xs", save !== "idle" && save !== "saving" && save !== "saved" ? "font-semibold text-danger" : "text-foreground-mute")}>
        {saveText}
      </p>
    </section>
  );
}

function Meter({ acc }: { acc: ReturnType<typeof accuracy> }) {
  const checked = acc.right + acc.fixed;
  const pct = acc.pct ?? 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-bold uppercase tracking-[0.1em] text-foreground-dim">AI accuracy</span>
        <span className="font-mono font-bold tabular-nums text-foreground">{acc.pct === null ? "Nothing checked yet" : `${acc.pct}% · ${acc.right} right, ${acc.fixed} fixed`}</span>
      </div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-raised">
        <div className={cx("h-full rounded-full", pct >= 80 ? "bg-[var(--data-positive)]" : "bg-accent")} style={{ width: `${pct}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-foreground-mute" style={{ left: "80%" }} />
      </div>
      <p className="text-xs text-foreground-mute">
        {checked === 0
          ? "Tap Right or fix a tag and this fills in. The line marks 80%."
          : pct >= 80
            ? "The guesses are good enough to lean on. Keep checking a few."
            : "Under 80%, so check every tag before trusting the numbers below."}
      </p>
    </div>
  );
}

function Pick({ label, options, value, ai, onPick }: { label: string; options: { id: string }[]; value: string | null; ai: string | null; onPick: (v: string | null) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-foreground-mute">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.id} type="button" className={chip(value === o.id)} aria-pressed={value === o.id} onClick={() => onPick(value === o.id ? null : o.id)}>
            {o.id}
            {ai === o.id && value !== o.id && <span className="ml-1.5 text-accent" aria-label="the AI's guess">•</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
