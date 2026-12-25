"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { makeReelMp4Action, shareReelAction } from "@/app/actions/game-film";
import { ReelPlayer } from "@/components/film/reel-player";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { applyPace, PACES, type Clip, type Pace } from "@/lib/film/clips";
import { duration, estimateMp4Bytes, fullness, mb, reelSeconds, REEL_CAP_BYTES } from "@/lib/film/storage";

export interface BuilderGame {
  id: string;
  name: string;
  date: string;
  videoId: string;
  players: { id: string; jersey: string | number; name: string }[];
  clips: Clip[];
}

export function ReelBuilder({ teamId, games, used }: { teamId: string; games: BuilderGame[]; used: number }) {
  const [gameId, setGameId] = useState(games[0]?.id ?? "");
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [pace, setPace] = useState<Pace>("tight");
  const [watching, setWatching] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; made?: boolean } | null>(null);
  const [busy, startBusy] = useTransition();

  const game = games.find((g) => g.id === gameId) ?? null;
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of game?.clips ?? []) if (c.playerId) m.set(c.playerId, (m.get(c.playerId) ?? 0) + 1);
    return m;
  }, [game]);
  const players = (game?.players ?? []).filter((p) => counts.has(p.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const player = players.find((p) => p.id === playerId) ?? null;
  const clips = useMemo(
    () => (game && player ? applyPace(game.clips.filter((c) => c.playerId === player.id).sort((a, b) => a.at - b.at), pace) : []),
    [game, player?.id, pace], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const seconds = clips.length ? reelSeconds(clips) : 0;
  const estimate = estimateMp4Bytes(seconds);
  const full = fullness(used) === "full";

  function pick<T>(set: (v: T) => void, v: T) {
    set(v);
    setResult(null);
    setWatching(false);
  }

  function input() {
    return {
      title: `#${player?.jersey} ${player?.name}`,
      subtitle: `${game?.name} ${game?.date}`,
      videoId: game?.videoId ?? "",
      clips: clips.map((c) => ({ start: c.start, end: c.end, label: c.label, when: c.when })),
    };
  }

  function make(mp4: boolean) {
    if (!game || !player) return;
    setResult(null);
    startBusy(async () => {
      const res = mp4 ? await makeReelMp4Action(teamId, game.id, input()) : await shareReelAction(teamId, game.id, input());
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

  if (games.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface p-5 text-center text-sm text-foreground-dim">
        No game has film yet. Open a game, tap Film, add the YouTube link and line up a few plays, then come back here to build reels from it.
      </p>
    );
  }

  const chip = (on: boolean) =>
    cx("min-h-9 rounded-full border px-3.5 text-xs font-bold", on ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-foreground");

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Game</p>
        <div className="flex flex-wrap gap-2">
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === gameId}
              className={chip(g.id === gameId)}
              onClick={() => {
                pick(setGameId, g.id);
                setPlayerId(null);
              }}
            >
              {g.name} · {g.date}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Player</p>
        {players.length === 0 ? (
          <p className="text-sm text-foreground-dim">No clips for this game yet. Line up some plays on the game&rsquo;s film page first.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {players.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === playerId} className={chip(p.id === playerId)} onClick={() => pick(setPlayerId, p.id)}>
                #{p.jersey} {p.name} · {counts.get(p.id)}
              </button>
            ))}
          </div>
        )}
      </section>

      {player && (
        <>
          <section className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-foreground-dim">Clip length</p>
            <div className="flex flex-wrap gap-2">
              {PACES.map((p) => (
                <button key={p.pace} type="button" aria-pressed={pace === p.pace} className={chip(pace === p.pace)} onClick={() => pick(setPace, p.pace)}>
                  {p.label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <p className="text-sm text-foreground">
              <span className="font-bold">{clips.length} clips</span> · about {duration(seconds)} · MP4 about {mb(estimate)} MB
            </p>
            <Button variant="secondary" size="sm" onClick={() => setWatching((w) => !w)}>
              {watching ? "Hide preview" : "Watch reel"}
            </Button>
            {watching && game && <ReelPlayer videoId={game.videoId} clips={clips.map((c) => ({ start: c.start, end: c.end, label: c.label, when: c.when }))} />}
            {full && (
              <p className="text-xs font-semibold text-danger">
                Storage is full ({mb(used)} of {mb(REEL_CAP_BYTES)} MB). Delete reels in <Link href={`/teams/${teamId}/highlights`} className="underline">Highlights</Link> to make an MP4. A share link still works.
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
            {result && (
              <p role="status" className={cx("break-all text-sm font-semibold", result.ok ? "text-foreground" : "text-danger")}>
                {result.ok ? (
                  <>
                    {result.made ? "Making the MP4. " : ""}Link copied: {result.text}{" "}
                    <Link href={`/teams/${teamId}/highlights`} className="text-accent underline">
                      See it in Highlights
                    </Link>
                  </>
                ) : (
                  result.text
                )}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
