"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { makeReelMp4Action, shareReelAction } from "@/app/actions/game-film";
import { ReelPlayer } from "@/components/film/reel-player";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { applyPace, MOMENT_KINDS, PACES, type Clip, type MomentKind, type Pace } from "@/lib/film/clips";
import { duration, estimateMp4Bytes, fullness, mb, reelSeconds, REEL_CAP_BYTES } from "@/lib/film/storage";

export interface LibraryClip extends Clip {
  gameId: string;
  gameName: string;
  dateLabel: string;
  videoId: string;
}

export interface LibraryPlayer {
  id: string;
  jersey: string;
  name: string;
}

const MAX_CLIPS = 150;

export function ClipLibrary({
  teamId,
  clips,
  players,
  games,
  used,
  initial,
}: {
  teamId: string;
  clips: LibraryClip[];
  players: LibraryPlayer[];
  games: { id: string; label: string }[];
  used: number;
  initial: { player: string | null; kind: string | null; game: string | null };
}) {
  const [playerId, setPlayerId] = useState<string | null>(initial.player && clips.some((c) => c.playerId === initial.player) ? initial.player : null);
  const [kinds, setKinds] = useState<Set<MomentKind>>(new Set(MOMENT_KINDS.some((k) => k.kind === initial.kind) ? [initial.kind as MomentKind] : []));
  const [gameIds, setGameIds] = useState<Set<string>>(new Set(initial.game && games.some((g) => g.id === initial.game) ? [initial.game] : []));
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [pace, setPace] = useState<Pace>("tight");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [watching, setWatching] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; made?: boolean } | null>(null);
  const [busy, startBusy] = useTransition();

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of clips) if (c.playerId) m.set(c.playerId, (m.get(c.playerId) ?? 0) + 1);
    return m;
  }, [clips]);
  const shownPlayers = players.filter((p) => counts.has(p.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const kindCounts = useMemo(() => {
    const m = new Map<MomentKind, number>();
    for (const c of clips) if (c.kind) m.set(c.kind, (m.get(c.kind) ?? 0) + 1);
    return m;
  }, [clips]);
  const gameCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of clips) m.set(c.gameId, (m.get(c.gameId) ?? 0) + 1);
    return m;
  }, [clips]);
  const kindOptions = MOMENT_KINDS.filter((k) => clips.some((c) => c.kind === k.kind));

  const filtered = useMemo(
    () =>
      clips.filter(
        (c) => (!playerId || c.playerId === playerId) && (kinds.size === 0 || (c.kind !== null && kinds.has(c.kind))) && (gameIds.size === 0 || gameIds.has(c.gameId)) && (!confirmedOnly || c.confirmed),
      ),
    [clips, playerId, kinds, gameIds, confirmedOnly],
  );
  const chosen = useMemo(() => applyPace(filtered.filter((c) => !left.has(c.id)), pace) as LibraryClip[], [filtered, left, pace]);
  const capped = chosen.slice(0, MAX_CLIPS);
  const seconds = capped.length ? reelSeconds(capped) : 0;
  const full = fullness(used) === "full";
  const gameCount = new Set(capped.map((c) => c.gameId)).size;

  function change<T>(set: (v: T) => void, v: T) {
    set(v);
    setLeft(new Set());
    setResult(null);
    setWatching(false);
  }

  function toggleIn<T>(cur: Set<T>, set: (v: Set<T>) => void, v: T) {
    const next = new Set(cur);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    change(set, next);
  }

  function toggle(id: string) {
    setLeft((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setResult(null);
    setWatching(false);
  }

  const reelClips = capped.map((c) => {
    const p = c.playerId ? playerById.get(c.playerId) : null;
    return {
      start: c.start,
      end: c.end,
      label: p ? `#${p.jersey} ${p.name} · ${c.label}` : c.label,
      when: c.when,
      v: c.videoId,
      g: gameCount > 1 ? `${c.gameName} · ${c.dateLabel}` : undefined,
    };
  });

  function reelInput() {
    const who = playerId ? (() => { const p = playerById.get(playerId); return p ? `#${p.jersey} ${p.name}` : "Player"; })() : "Team";
    const what = kinds.size === 0 ? "Highlights" : MOMENT_KINDS.filter((k) => kinds.has(k.kind)).map((k) => k.label).join(" + ");
    const first = capped[0];
    const dates = [...new Set(capped.map((c) => c.dateLabel))];
    const subtitle =
      gameCount === 1 ? `${first.gameName} ${first.dateLabel}` : `${gameCount} games · ${dates[0]} to ${dates[dates.length - 1]}`;
    return { title: `${who} · ${what}`, subtitle, videoId: first.videoId, clips: reelClips, gameId: first.gameId };
  }

  function make(mp4: boolean) {
    if (!capped.length) return;
    setResult(null);
    const { gameId: firstGame, ...input } = reelInput();
    startBusy(async () => {
      const res = mp4 ? await makeReelMp4Action(teamId, firstGame, input) : await shareReelAction(teamId, firstGame, input);
      if ("error" in res) {
        setResult({ ok: false, text: res.error });
        return;
      }
      const url = `${window.location.origin}/reel/${res.id}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // the link is still shown to copy by hand
      }
      setResult({ ok: true, text: url, made: mp4 });
    });
  }

  const chip = (on: boolean) => cx("min-h-9 rounded-full border px-3.5 text-xs font-bold", on ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-foreground");

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Player</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={playerId === null} className={chip(playerId === null)} onClick={() => change(setPlayerId, null)}>
            Everyone
          </button>
          {shownPlayers.map((p) => (
            <button key={p.id} type="button" aria-pressed={playerId === p.id} className={chip(playerId === p.id)} onClick={() => change(setPlayerId, p.id)}>
              #{p.jersey} {p.name} · {counts.get(p.id)}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Play &middot; tap to combine</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={kinds.size === 0} className={chip(kinds.size === 0)} onClick={() => change(setKinds, new Set())}>
            All
          </button>
          {kindOptions.map((k) => (
            <button key={k.kind} type="button" aria-pressed={kinds.has(k.kind)} className={chip(kinds.has(k.kind))} onClick={() => toggleIn(kinds, setKinds, k.kind)}>
              {k.label} &middot; {kindCounts.get(k.kind) ?? 0}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Game &middot; tap to combine</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={gameIds.size === 0} className={chip(gameIds.size === 0)} onClick={() => change(setGameIds, new Set())}>
            All games
          </button>
          {games.map((g) => (
            <button key={g.id} type="button" aria-pressed={gameIds.has(g.id)} className={chip(gameIds.has(g.id))} onClick={() => toggleIn(gameIds, setGameIds, g.id)}>
              {g.label} &middot; {gameCounts.get(g.id) ?? 0}
            </button>
          ))}
          <button type="button" aria-pressed={confirmedOnly} className={chip(confirmedOnly)} onClick={() => change(setConfirmedOnly, !confirmedOnly)}>
            Confirmed only
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-foreground">
          <span className="font-bold">
            {capped.length} clip{capped.length === 1 ? "" : "s"}
          </span>
          {capped.length > 0 && (
            <>
              {" "}
              from {gameCount} game{gameCount === 1 ? "" : "s"} · about {duration(seconds)} · MP4 about {mb(estimateMp4Bytes(seconds))} MB
            </>
          )}
          {chosen.length > MAX_CLIPS && <span className="text-foreground-dim"> (a reel holds {MAX_CLIPS}; narrow the filters for the rest)</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {PACES.map((p) => (
            <button key={p.pace} type="button" aria-pressed={pace === p.pace} className={chip(pace === p.pace)} onClick={() => change(setPace, p.pace)}>
              {p.label}
            </button>
          ))}
          <span className="text-xs text-foreground-dim">{PACES.find((p) => p.pace === pace)?.pre}s before, {PACES.find((p) => p.pace === pace)?.post}s after</span>
        </div>
        {capped.length > 0 && (
          <>
            <Button variant="secondary" size="sm" onClick={() => setWatching((w) => !w)}>
              {watching ? "Hide preview" : "Watch these"}
            </Button>
            {watching && <ReelPlayer videoId={capped[0].videoId} clips={reelClips} />}
            {full && (
              <p className="text-xs font-semibold text-danger">
                Storage is full ({mb(used)} of {mb(REEL_CAP_BYTES)} MB). Delete reels in <Link href={`/teams/${teamId}/film/reels`} className="underline">Reels</Link> to make an MP4. A share link still works.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || full} onClick={() => make(true)}>
                {busy ? "Working…" : "Make MP4"}
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => make(false)}>
                Share link
              </Button>
            </div>
          </>
        )}
        {result && (
          <p role="status" className={cx("break-all text-sm font-semibold", result.ok ? "text-foreground" : "text-danger")}>
            {result.ok ? (
              <>
                {result.made ? "Making the MP4. " : ""}Link copied: {result.text}{" "}
                <Link href={`/teams/${teamId}/film/reels`} className="text-accent underline">
                  See it in Reels
                </Link>
              </>
            ) : (
              result.text
            )}
          </p>
        )}
      </section>

      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">
          Clips · tap one to leave it out ({capped.length} of {filtered.length} in)
        </p>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {filtered.map((c) => {
          const on = !left.has(c.id);
          const p = c.playerId ? playerById.get(c.playerId) : null;
          return (
            <li key={c.id}>
              <button type="button" onClick={() => toggle(c.id)} aria-pressed={on} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left">
                <span
                  aria-hidden
                  className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-black", on ? "border-accent bg-accent text-on-accent" : "border-line-strong")}
                >
                  {on ? "✓" : ""}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-foreground">
                    {p ? `#${p.jersey} ${p.name} · ` : ""}
                    {c.label}
                  </span>
                  <span className="block text-xs text-foreground-dim">
                    {c.gameName} · {c.dateLabel} · {c.when}
                    {!c.confirmed && " · estimated"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        </ul>
      </section>
    </div>
  );
}
