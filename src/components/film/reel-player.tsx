"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { clock, reelSegments, watchUrl } from "@/lib/film/clips";
import type { ReelClip } from "@/lib/film/store";
import { YtPlayer, type FilmPlayer } from "./yt-player";

/** A highlight reel for anyone with the link: the player plus the list of plays, one tap to run them all. */
export function ReelPlayer({ videoId, clips }: { videoId: string; clips: ReelClip[] }) {
  const segments = useMemo(() => reelSegments(clips), [clips]);
  const playerRef = useRef<FilmPlayer>(null);
  const at = useRef<number | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);

  function run(i: number) {
    at.current = i;
    setCurrent(i);
    setDone(false);
    playerRef.current?.playClip(segments[i].start, segments[i].end, segments[i].v);
  }

  function onEnded() {
    const i = at.current;
    if (i === null) return;
    // Loading the next clip (loadVideoById, every time, even within the same video) can report "ended" a
    // moment too early or leave a stale one from the clip just before - trust it only once playback is
    // actually at this clip's own end, or the reel skips every other line jumping through a long "play all".
    if ((playerRef.current?.time() ?? 0) < segments[i].end - 2) return;
    if (i + 1 < segments.length) run(i + 1);
    else {
      at.current = null;
      setCurrent(null);
      setDone(true);
    }
  }

  return (
    <div className="space-y-4">
      <YtPlayer ref={playerRef} videoId={videoId} onEnded={onEnded} onError={() => setError(true)} onState={() => {}} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="lg" onClick={() => run(0)}>
          {current === null ? (done ? "Watch again" : "Play the reel") : "Restart the reel"}
        </Button>
        {current !== null && (
          <span className="text-xs font-bold uppercase tracking-[0.1em] text-foreground-dim">
            Part {current + 1} of {segments.length}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
          YouTube will not play this video here.{" "}
          <a href={watchUrl(segments[0].v ?? videoId, segments[0].start)} target="_blank" rel="noopener noreferrer" className="underline">
            Open it on YouTube
          </a>
        </p>
      )}
      <ol className="space-y-1.5">
        {segments.map((s, i) => (
          <li key={`${s.v ?? ""}${s.start}`}>
            <button
              type="button"
              onClick={() => run(i)}
              className={cx(
                "flex w-full flex-col gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors",
                current === i ? "border-accent bg-accent/10" : "border-line bg-surface hover:border-accent",
              )}
            >
              <span className="truncate text-sm font-bold text-foreground">{s.labels.join(" · ")}</span>
              <span className="truncate text-xs font-semibold tabular-nums text-foreground-mute">
                {s.g && `${s.g} · `}
                {s.whens?.length ? s.whens.join(" · ") : clock(s.start)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
