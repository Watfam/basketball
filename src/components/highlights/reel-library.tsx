"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteReelsAction, setReelKeepAction } from "@/app/actions/highlights";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { cx } from "@/components/ui/cx";
import { duration, mb, reelSeconds, usedBytes } from "@/lib/film/storage";
import type { ReelRow } from "@/lib/film/store";
import { StorageMeter } from "./storage-meter";

export interface LibraryGame {
  id: string;
  label: string;
  color: string;
}

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function ReelLibrary({ teamId, reels, games }: { teamId: string; reels: ReelRow[]; games: LibraryGame[] }) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const making = reels.some((r) => r.mp4.status === "queued" || r.mp4.status === "working");
  useEffect(() => {
    if (!making) return;
    const t = setInterval(() => router.refresh(), 8000);
    return () => clearInterval(t);
  }, [making, router]);

  const sizeOf = (r: ReelRow) => usedBytes([{ mp4Status: r.mp4.status, bytes: r.bytes }]);
  const used = reels.reduce((n, r) => n + sizeOf(r), 0);
  const going = reels.filter((r) => picked.has(r.id)).reduce((n, r) => n + sizeOf(r), 0);
  const meterGames = games.map((g) => {
    const mine = reels.filter((r) => r.gameId === g.id);
    return { ...g, bytes: mine.reduce((n, r) => n + sizeOf(r), 0), going: mine.filter((r) => picked.has(r.id)).reduce((n, r) => n + sizeOf(r), 0) };
  });

  function toggle(id: string) {
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function stopPicking() {
    setPicking(false);
    setPicked(new Set());
  }

  function remove(ids: string[]) {
    setMessage(null);
    startBusy(async () => {
      const res = await deleteReelsAction(teamId, ids);
      if (res.error) {
        setMessage(res.error);
        return;
      }
      setOpen(null);
      stopPicking();
      router.refresh();
    });
  }

  function keep(r: ReelRow) {
    startBusy(async () => {
      const res = await setReelKeepAction(teamId, r.id, !r.keep);
      if (res.error) setMessage(res.error);
      else router.refresh();
    });
  }

  function copyLink(id: string) {
    navigator.clipboard?.writeText(`${window.location.origin}/reel/${id}`).then(() => {
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1800);
    });
  }

  return (
    <div className="space-y-4">
      <StorageMeter games={meterGames} used={used} going={going} />

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-foreground-dim">
          {reels.length} reel{reels.length === 1 ? "" : "s"}
        </p>
        {reels.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => (picking ? stopPicking() : setPicking(true))}>
            {picking ? "Done" : "Select"}
          </Button>
        )}
      </div>

      {message && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {message}
        </p>
      )}

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {reels.map((r) => {
          const game = gameById.get(r.gameId);
          const isOpen = open === r.id && !picking;
          const size = r.mp4.status === "done" ? (r.bytes ?? 0) : 0;
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => (picking ? toggle(r.id) : setOpen(isOpen ? null : r.id))}
                aria-pressed={picking ? picked.has(r.id) : undefined}
                aria-expanded={picking ? undefined : isOpen}
                className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left"
              >
                {picking ? (
                  <span
                    aria-hidden
                    className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-black", picked.has(r.id) ? "border-accent bg-accent text-on-accent" : "border-line-strong")}
                  >
                    {picked.has(r.id) ? "✓" : ""}
                  </span>
                ) : (
                  <span aria-hidden className="h-9 w-2.5 shrink-0 rounded-[3px]" style={{ background: game?.color ?? "var(--line-strong)" }} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-foreground">{r.title}</span>
                  <span className="block text-xs text-foreground-dim">
                    {r.subtitle || game?.label} · {duration(reelSeconds(r.clips))} · made {dateLabel(r.createdAt)}
                  </span>
                </span>
                <Status r={r} />
                <span className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground">{size ? `${mb(size)} MB` : "—"}</span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line bg-background/60 px-3.5 py-3">
                  {r.mp4.status === "failed" && <p className="text-xs font-semibold text-danger">The MP4 did not finish. {r.mp4.error ?? ""}</p>}
                  {r.mp4.status === "done" && (
                    <p className="text-xs text-foreground-dim">
                      {r.keep ? "Kept: the cleanup skips this file." : "This file is removed 30 days after it was made. The share link keeps working."}
                    </p>
                  )}
                  {r.mp4.status === "none" && <p className="text-xs text-foreground-dim">Link only. It plays from YouTube and uses no storage.</p>}
                  <div className="flex flex-wrap gap-2">
                    <a href={`/reel/${r.id}`} className="inline-flex min-h-9 items-center rounded-full border border-line-strong px-3.5 text-xs font-extrabold uppercase tracking-[0.08em] text-foreground">
                      {r.mp4.url ? "Share page" : "Watch"}
                    </a>
                    <Button variant="secondary" size="sm" onClick={() => copyLink(r.id)}>
                      {copied === r.id ? "Link copied" : "Copy link"}
                    </Button>
                    {r.mp4.url && (
                      <Button variant="secondary" size="sm" onClick={() => setPlaying(playing === r.id ? null : r.id)}>
                        {playing === r.id ? "Hide video" : "Play MP4"}
                      </Button>
                    )}
                    {r.mp4.status === "done" && (
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => keep(r)}>
                        {r.keep ? "Stop keeping" : "Keep file"}
                      </Button>
                    )}
                  </div>
                  {playing === r.id && r.mp4.url && (
                    <div className="space-y-2">
                      <video src={r.mp4.url} crossOrigin="anonymous" controls playsInline autoPlay preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
                      <a href={r.mp4.url} download className="text-xs font-bold uppercase tracking-[0.1em] text-accent underline">
                        Save the file
                      </a>
                    </div>
                  )}
                  <ConfirmDelete
                    label="Delete reel"
                    question="Delete this reel? The video file and the share link both go, and it can't be undone."
                    busy={busy}
                    onConfirm={() => remove([r.id])}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {picking && (
        <div className="sticky bottom-24 z-10 space-y-2 rounded-2xl border border-line-strong bg-surface p-3 shadow-lg">
          {picked.size === 0 ? (
            <p className="text-center text-sm text-foreground-dim">Tap reels to select them.</p>
          ) : (
            <>
              <p className="text-center text-sm font-semibold text-foreground">
                {picked.size} selected{going > 0 ? ` · frees ${mb(going)} MB` : ""}
              </p>
              <ConfirmDelete
                label={`Delete ${picked.size} reel${picked.size === 1 ? "" : "s"}`}
                question={`Delete ${picked.size} reel${picked.size === 1 ? "" : "s"}? The video files and share links all go, and it can't be undone.`}
                busy={busy}
                onConfirm={() => remove([...picked])}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Status({ r }: { r: ReelRow }) {
  const base = "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em]";
  if (r.mp4.status === "queued" || r.mp4.status === "working") return <span className={cx(base, "bg-accent/15 text-accent")}>Making</span>;
  if (r.mp4.status === "failed") return <span className={cx(base, "bg-danger/15 text-danger")}>Failed</span>;
  if (r.mp4.status === "none") return <span className={cx(base, "bg-raised text-foreground-mute")}>Link</span>;
  if (r.keep) return <span className={cx(base, "bg-raised text-foreground-dim")}>Kept</span>;
  return null;
}
