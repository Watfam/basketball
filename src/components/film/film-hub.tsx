"use client";

import { useState, useTransition } from "react";
import { saveFilmAction } from "@/app/actions/game-film";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import type { FilmState } from "@/lib/film/status";

export interface HubGame {
  id: string;
  name: string;
  dateLabel: string;
  videoId: string | null;
  hasLog: boolean;
  state: FilmState;
  percent: number;
  clips: number;
  reels: number;
}

const NEXT: Record<FilmState, string> = {
  none: "Add the YouTube link",
  linked: "Line up the plays",
  partial: "Finish lining up",
  synced: "Ready for reels",
};

export function FilmHub({ teamId, games }: { teamId: string; games: HubGame[] }) {
  const withFilm = games.filter((g) => g.state !== "none").length;
  const clips = games.reduce((n, g) => n + g.clips, 0);
  const reels = games.reduce((n, g) => n + g.reels, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-foreground-dim">
        {withFilm} of {games.length} game{games.length === 1 ? "" : "s"} with film · {clips} clip{clips === 1 ? "" : "s"} placed · {reels} reel{reels === 1 ? "" : "s"}
      </p>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {games.map((g) => (
          <GameRow key={g.id} teamId={teamId} game={g} />
        ))}
      </ul>
    </div>
  );
}

function GameRow({ teamId, game }: { teamId: string; game: HubGame }) {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const href = `/teams/${teamId}/games/${game.id}/film`;

  function save() {
    setError(null);
    start(async () => {
      const res = await saveFilmAction(teamId, game.id, { video: link, anchors: [], marks: [] });
      if (res.error) setError(res.error);
      // A full page load: the film page's YouTube player is blocked if it is reached by an in-app navigation (see next.config.ts).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      else window.location.assign(href);
    });
  }

  return (
    <li className="space-y-2 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{game.name}</p>
          <p className="text-xs text-foreground-dim">
            {game.dateLabel}
            {game.state !== "none" && ` · ${game.clips} clip${game.clips === 1 ? "" : "s"}`}
            {game.reels > 0 && ` · ${game.reels} reel${game.reels === 1 ? "" : "s"}`}
          </p>
        </div>
        <Chip state={game.state} percent={game.percent} />
        {game.state !== "none" && (
          <a href={href} className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line-strong px-3.5 text-xs font-extrabold uppercase tracking-[0.08em] text-foreground">
            Open
          </a>
        )}
      </div>
      {game.state !== "none" && game.state !== "synced" && <p className="text-xs text-foreground-dim">{NEXT[game.state]}.</p>}
      {game.state === "none" && (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Paste the YouTube link"
              inputMode="url"
              aria-label={`YouTube link for ${game.name}`}
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-line-strong bg-background px-3 text-sm text-foreground"
            />
            <Button size="sm" disabled={busy || !link.trim()} onClick={save}>
              {busy ? "Saving" : "Add"}
            </Button>
          </div>
          {!game.hasLog && <p className="text-xs text-foreground-dim">No stats are logged for this game yet, so there are no plays to line up.</p>}
          {error && (
            <p role="alert" className="text-xs font-semibold text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Chip({ state, percent }: { state: FilmState; percent: number }) {
  const base = "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em]";
  if (state === "none") return <span className={cx(base, "bg-raised text-foreground-mute")}>No video</span>;
  if (state === "linked") return <span className={cx(base, "bg-raised text-foreground-dim")}>Linked</span>;
  if (state === "partial") return <span className={cx(base, "bg-accent/15 text-accent")}>Synced {percent}%</span>;
  return <span className={cx(base, "bg-accent text-on-accent")}>Synced {percent}%</span>;
}
