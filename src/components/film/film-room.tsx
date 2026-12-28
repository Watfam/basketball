"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { makeReelMp4Action, reelMp4StatusAction, removeFilmAction, requestSyncAction, saveFilmAction, shareReelAction } from "@/app/actions/game-film";
import { applyAutoAnchors } from "@/lib/film/autosync";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { cardClass, Eyebrow } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { Input, Select } from "@/components/ui/field";
import { applyPace, buildClips, checkReason, clock, dropAnchor, highlightsText, fitCheck, importAnchors, MOMENT_KINDS, nextToCheck, PACES, placeMoment, PRE_ROLL, reach, reelSegments, setAnchor, watchUrl, youtubeId, type Anchor, type Clip, type Mark, type Moment, type MomentKind, type Pace } from "@/lib/film/clips";
import type { ReelMp4, SyncStatus } from "@/lib/film/store";
import { YtPlayer, type FilmPlayer } from "./yt-player";

export interface FilmPlayerInfo {
  id: string;
  jersey: string;
  name: string;
}

interface Props {
  teamId: string;
  gameId: string;
  gameName: string;
  players: FilmPlayerInfo[];
  moments: Moment[];
  initial: { videoId: string; anchors: Anchor[]; marks: Mark[] } | null;
  notReady: string | null;
  sync: { status: SyncStatus; error: string | null; finishedAt: string | null; readings: number } | null;
  hasLog: boolean;
  proposal: { anchors: Anchor[]; kept: number; given: number; placed: number; total: number } | { error: string } | null;
}

const chip = (on: boolean) =>
  cx(
    "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-xs font-extrabold uppercase tracking-[0.08em] transition-colors",
    on ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-foreground-dim hover:border-accent",
  );

export function FilmRoom({ teamId, gameId, gameName, players, moments, initial, notReady, sync, hasLog, proposal }: Props) {
  const router = useRouter();
  const [videoId, setVideoId] = useState(initial?.videoId ?? null);
  const [anchors, setAnchors] = useState<Anchor[]>(initial?.anchors ?? []);
  const [marks, setMarks] = useState<Mark[]>(initial?.marks ?? []);
  const [tab, setTab] = useState<"sync" | "clips">(initial && initial.anchors.length ? "clips" : "sync");
  const [who, setWho] = useState<string>("all");
  const [pace, setPace] = useState<Pace>("tight");
  const [kinds, setKinds] = useState<MomentKind[]>(MOMENT_KINDS.map((k) => k.kind));
  const [selected, setSelected] = useState<number | null>(null);
  const [guided, setGuided] = useState(false);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState<number | null>(null);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | string>("idle");
  const [reel, setReel] = useState<{ i: number; total: number } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [shared, setShared] = useState<{ ok: boolean; text: string } | null>(null);
  const [mp4, setMp4] = useState<{ id: string; link: string; state: ReelMp4 } | null>(null);
  const [markText, setMarkText] = useState("");
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [nowId, setNowId] = useState<string | null>(null);

  const playerRef = useRef<FilmPlayer>(null);
  const reelRef = useRef<{ start: number; end: number }[] | null>(null);
  const reelAt = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const skipped = useRef<number[]>([]);
  const reelIds = useRef<string[] | null>(null);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const tag = (id: string | null) => {
    const p = id ? byId.get(id) : null;
    return p ? `#${p.jersey} ${p.name}` : "Team";
  };
  const clips = useMemo(() => buildClips(moments, anchors, marks), [moments, anchors, marks]);
  const tip = anchors.find((a) => a.n === null) ?? null;
  const confirmed = anchors.filter((a) => a.n !== null).length;
  const target = selected === null ? null : (moments.find((m) => m.n === selected) ?? null);
  const timed = moments.length > 0 && moments[0].rate === 1;
  const fit = useMemo(() => fitCheck(moments, anchors), [moments, anchors]);
  const near = useMemo(() => reach(moments, anchors), [moments, anchors]);

  useEffect(() => {
    const t = setInterval(() => setNow(playerRef.current?.time() ?? 0), 400);
    return () => clearInterval(t);
  }, []);

  const mp4Id = mp4?.id ?? null;
  const mp4Active = mp4?.state.status === "queued" || mp4?.state.status === "working";
  useEffect(() => {
    if (!mp4Id || !mp4Active) return;
    const t = setInterval(async () => {
      const state = await reelMp4StatusAction(mp4Id);
      if (state) setMp4((cur) => (cur && cur.id === mp4Id ? { ...cur, state } : cur));
    }, 8000);
    return () => clearInterval(t);
  }, [mp4Id, mp4Active]);

  function persist(nextAnchors: Anchor[], nextMarks: Mark[]) {
    if (!videoId) return;
    setAnchors(nextAnchors);
    setMarks(nextMarks);
    setSave("saving");
    pending.current++;
    chain.current = chain.current.then(async () => {
      const res = await saveFilmAction(teamId, gameId, { video: videoId, anchors: nextAnchors, marks: nextMarks });
      pending.current--;
      if (res.error) setSave(res.error);
      else if (pending.current === 0) setSave("saved");
    });
  }

  function addLink() {
    const id = youtubeId(link);
    if (!id) {
      setLinkError("That does not look like a YouTube link.");
      return;
    }
    setLinkError(null);
    startBusy(async () => {
      const res = await saveFilmAction(teamId, gameId, { video: link, anchors: [], marks: [] });
      if (res.error) setLinkError(res.error);
      else {
        setVideoId(id);
        setAnchors([]);
        setMarks([]);
      }
    });
  }

  function removeFilm() {
    startBusy(async () => {
      const res = await removeFilmAction(teamId, gameId);
      if (res.error) setSave(res.error);
      else {
        setVideoId(null);
        setAnchors([]);
        setMarks([]);
        setLink("");
      }
    });
  }

  function runImport() {
    const res = importAnchors(importText, moments, anchors);
    if ("error" in res) {
      setImportMsg({ ok: false, text: res.error });
      return;
    }
    persist(res.anchors, marks);
    setImportText("");
    setImportMsg({
      ok: true,
      text: `Lined up ${res.used} play${res.used === 1 ? "" : "s"}${res.replaced ? `, replacing ${res.replaced} you had already pinned` : ""}${res.unmatched ? `. ${res.unmatched} did not match a play in this game and were skipped` : ""}.`,
    });
    setTab("clips");
  }

  const syncing = sync?.status === "queued" || sync?.status === "working";
  useEffect(() => {
    if (!syncing) return;
    const t = setInterval(() => router.refresh(), 8000);
    return () => clearInterval(t);
  }, [syncing, router]);

  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const autoCount = anchors.filter((a) => a.auto).length;

  function askSync() {
    setSyncMsg(null);
    startBusy(async () => {
      const res = await requestSyncAction(teamId, gameId);
      if (res.error) setSyncMsg({ ok: false, text: res.error });
      else router.refresh();
    });
  }

  function applySync() {
    if (!proposal || "error" in proposal) return;
    const next = applyAutoAnchors(anchors, proposal.anchors);
    persist(next, marks);
    setSyncMsg({ ok: true, text: `Lined up ${proposal.anchors.length} play${proposal.anchors.length === 1 ? "" : "s"} from the scoreboard. Check a few; anything you pin yourself replaces it.` });
    setTab("clips");
  }

  function clearAuto() {
    persist(anchors.filter((a) => !a.auto), marks);
    setSyncMsg({ ok: true, text: "Removed the plays lined up automatically. The ones you pinned stay." });
  }

  function jumpTo(at: number) {
    reelRef.current = null;
    setReel(null);
    playerRef.current?.seek(at - PRE_ROLL);
  }

  function confirmMoment(m: Moment) {
    const next = setAnchor(anchors, { sec: m.sec, at: playerRef.current?.time() ?? now, n: m.n });
    persist(next, marks);
    if (guided) goTo(nextToCheck(moments, next, skipped.current), next);
  }

  function goTo(m: Moment | null, using: Anchor[]) {
    if (!m || reach(moments, using).near === moments.length) {
      setGuided(false);
      setSelected(null);
      return;
    }
    setSelected(m.n);
    const at = placeMoment(moments, using, m);
    if (at !== null) jumpTo(at);
  }

  function nudge(m: Moment, by: number) {
    const a = anchors.find((x) => x.n === m.n);
    if (!a) return;
    const next = { ...a, at: Math.max(0, a.at + by) };
    persist(setAnchor(anchors, next), marks);
    playerRef.current?.seek(next.at - 2);
  }

  function checkNext() {
    setGuided(true);
    skipped.current = [];
    goTo(nextToCheck(moments, anchors), anchors);
  }

  /** Plays list[i] and on through the rest. ids names the clips when list is one clip per tile (null for a reel of merged segments); leave it out to keep the last one. */
  function playClip(list: { start: number; end: number }[], i: number, ids?: string[] | null) {
    if (ids !== undefined) reelIds.current = ids;
    setNowId(reelIds.current?.[i] ?? null);
    reelRef.current = list;
    reelAt.current = i;
    setReel({ i, total: list.length });
    playerRef.current?.playClip(list[i].start, list[i].end);
  }

  function reelInput(playerId: string | null, list: Clip[]) {
    return {
      title: playerId ? tag(playerId) : "All players",
      subtitle: gameName,
      videoId: videoId ?? "",
      clips: list.map((c) => ({ start: c.start, end: c.end, label: c.label, when: c.when })),
    };
  }

  function makeMp4(playerId: string | null, list: Clip[]) {
    if (!videoId) return;
    setShared(null);
    setMp4(null);
    startBusy(async () => {
      const res = await makeReelMp4Action(teamId, gameId, reelInput(playerId, list));
      if ("error" in res) {
        setShared({ ok: false, text: res.error });
        return;
      }
      setMp4({ id: res.id, link: `${window.location.origin}/reel/${res.id}`, state: { status: "queued", url: null, error: null } });
    });
  }

  function shareReel(playerId: string | null, list: Clip[]) {
    if (!videoId) return;
    setShared(null);
    setMp4(null);
    startBusy(async () => {
      const res = await shareReelAction(teamId, gameId, reelInput(playerId, list));
      if ("error" in res) {
        setShared({ ok: false, text: res.error });
        return;
      }
      const url = `${window.location.origin}/reel/${res.id}`;
      setShared({ ok: true, text: url });
      try {
        await navigator.clipboard.writeText(url);
        setCopied("reel");
        setTimeout(() => setCopied((c) => (c === "reel" ? null : c)), 2400);
      } catch {
        // the link is still shown to copy by hand
      }
    });
  }

  function onEnded() {
    const list = reelRef.current;
    if (!list) return;
    // loadVideoById (used for every clip, even back-to-back ones in the same video) can report "ended" a
    // moment too early - trust it only once playback is actually at this clip's own end, or the reel skips
    // every other line running through it.
    if ((playerRef.current?.time() ?? 0) < list[reelAt.current].end - 2) return;
    const next = reelAt.current + 1;
    if (next < list.length) playClip(list, next);
    else {
      reelRef.current = null;
      setReel(null);
    }
  }

  function copy(key: string, text: string) {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
      },
      () => setCopied(null),
    );
  }

  function toggleKind(k: MomentKind) {
    setKinds((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));
  }

  function addMark(playerId: string | null) {
    const label = markText.trim() || "Clip";
    const mark: Mark = { id: `m${crypto.randomUUID().slice(0, 8)}`, at: playerRef.current?.time() ?? now, playerId, label };
    persist(anchors, [...marks, mark]);
    setMarkText("");
  }

  if (notReady) {
    return <p className="rounded-xl border border-line bg-surface p-4 text-sm text-foreground-dim">{notReady}</p>;
  }

  if (!videoId) {
    return (
      <div className={cx(cardClass, "space-y-3 p-4")}>
        <Eyebrow>Game film</Eyebrow>
        <p className="text-sm text-foreground-dim">
          Paste the YouTube link for {gameName}. The play-by-play already knows who scored, assisted, stole and blocked; you line it up with the video once and every player gets a highlight reel.
        </p>
        <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://youtu.be/..." inputMode="url" autoCapitalize="off" autoCorrect="off" aria-label="YouTube link" />
        {linkError && <p role="alert" className="text-xs font-semibold text-danger">{linkError}</p>}
        <Button size="lg" block disabled={busy || !link.trim()} onClick={addLink}>
          {busy ? "Saving…" : "Add the film"}
        </Button>
      </div>
    );
  }

  const shown = moments.filter((m) => kinds.includes(m.kind) && (who === "all" || m.playerId === who));
  const withMoments = players
    .map((p) => ({ p, count: clips.filter((c) => c.playerId === p.id).length }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);
  const clipsAll = who === "all" || !withMoments.some((x) => x.p.id === who);
  const clipPlayer = clipsAll ? null : who;
  const playerClips = applyPace(clips.filter((c) => (clipsAll || c.playerId === clipPlayer) && (c.kind === null || kinds.includes(c.kind))).sort((a, b) => a.at - b.at), pace);
  const estimated = playerClips.filter((c) => !c.confirmed).length;
  const nowIndex = nowId === null ? -1 : playerClips.findIndex((c) => c.id === nowId);
  const nowClip = nowIndex >= 0 ? playerClips[nowIndex] : null;
  const clipIds = playerClips.map((c) => c.id);
  const clipsMode = tab === "clips";
  const clipsBlocked = !tip && confirmed === 0 && moments.length > 0 && marks.length === 0;
  const saveText = save === "saving" ? "Saving…" : save === "saved" ? "Saved" : save === "idle" ? "" : save;
  const mine = target ? anchors.find((a) => a.n === target.n) : null;
  const est = target ? placeMoment(moments, anchors, target) : null;

  const paceNow = PACES.find((x) => x.pace === pace);

  return (
    <div className="@container space-y-4">
      <div className="flex gap-1 rounded-xl border border-line bg-surface p-1" role="tablist">
        {(
          [
            ["sync", "Line it up"],
            ["clips", "Highlights"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            type="button"
            onClick={() => setTab(k)}
            className={cx(
              "min-h-10 flex-1 rounded-lg text-xs font-extrabold uppercase tracking-[0.1em] transition-colors",
              tab === k ? "bg-accent text-on-accent" : "text-foreground-dim hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className={cx(
          "space-y-4 @2xl:grid @2xl:gap-x-6 @2xl:gap-y-4 @2xl:space-y-0",
          clipsMode ? "@2xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] @2xl:items-stretch" : "@2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @2xl:items-start",
        )}
      >
        <div className="sticky top-14 z-[5] -mx-4 bg-background px-4 pb-1 pt-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-gradient-to-b after:from-background after:to-transparent @2xl:static @2xl:mx-0 @2xl:bg-transparent @2xl:p-0 @2xl:after:hidden">
        <div className="space-y-2">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <YtPlayer
              key={videoId}
              ref={playerRef}
              videoId={videoId}
              flat
              onEnded={onEnded}
              onError={setVideoError}
              onState={setPlaying}
            />
            <div className="flex items-center gap-2 border-t border-line px-3 py-2">
              <Button size="sm" variant="secondary" onClick={() => playerRef.current?.toggle()}>
                {playing ? "Pause" : "Play"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => playerRef.current?.seek((playerRef.current?.time() ?? 0) - 5, playing)} aria-label="Back 5 seconds">
                -5s
              </Button>
              <Button size="sm" variant="secondary" onClick={() => playerRef.current?.seek((playerRef.current?.time() ?? 0) + 5, playing)} aria-label="Forward 5 seconds">
                +5s
              </Button>
              <span className="ml-auto font-mono text-sm font-bold tabular-nums text-foreground">{clock(now)}</span>
            </div>
          </div>
          {reel && (
            <div className="flex items-center justify-between rounded-lg bg-accent/10 px-3 py-1.5 text-xs font-bold text-accent">
              <span>
                Reel: part {reel.i + 1} of {reel.total}
              </span>
              <button
                type="button"
                className="min-h-9 px-2 uppercase tracking-[0.1em]"
                onClick={() => {
                  reelRef.current = null;
                  setReel(null);
                  playerRef.current?.toggle();
                }}
              >
                Stop
              </button>
            </div>
          )}
          {videoError !== null && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {videoError === 100
                ? "YouTube cannot find that video. Check the link."
                : "YouTube will not play this video here (the owner may have turned embedding off or made it private). "}
              <a href={watchUrl(videoId, 0)} target="_blank" rel="noopener noreferrer" className="underline">
                Open it on YouTube
              </a>
            </p>
          )}
        </div>
        </div>

        {clipsMode ? (
          <div className="min-w-0">
            {clipsBlocked ? (
              <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-foreground-dim">Line up the tip-off first (the other tab) and the clips appear here.</p>
            ) : (
              <div className={cx(cardClass, "flex h-full flex-col gap-3 p-4")}>
                <Eyebrow>
                  {nowClip
                    ? `Now playing · ${nowIndex + 1} of ${playerClips.length}`
                    : reel
                      ? `Reel · part ${reel.i + 1} of ${reel.total}`
                      : clipsAll
                        ? "All players"
                        : clipPlayer
                          ? tag(clipPlayer)
                          : "Hand-marked clips"}
                </Eyebrow>
                {nowClip ? (
                  <div className="space-y-1">
                    <p className="font-display text-4xl leading-none text-foreground">{nowClip.label}</p>
                    <p className="text-sm font-semibold text-foreground">
                      {nowClip.playerId ? tag(nowClip.playerId) : "Team"} · {nowClip.when}
                    </p>
                    <p className={cx("text-xs font-semibold", nowClip.confirmed ? "text-[var(--data-positive)]" : "text-foreground-mute")}>
                      {nowClip.confirmed ? "Lined up" : "Estimated"} · {clock(nowClip.start)} to {clock(nowClip.end)}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-foreground-dim">
                    {playerClips.length} clip{playerClips.length === 1 ? "" : "s"}
                    {estimated > 0 && ` · ${estimated} estimated`}. Tap a clip below to watch it, or play them all in a row.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={nowIndex <= 0} onClick={() => playClip(playerClips, nowIndex - 1, clipIds)}>
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    disabled={!playerClips.length || (nowClip !== null && nowIndex >= playerClips.length - 1)}
                    onClick={() => playClip(playerClips, nowClip ? nowIndex + 1 : 0, clipIds)}
                  >
                    {nowClip ? "Next clip" : "Play first clip"}
                  </Button>
                  <Button size="sm" variant="secondary" disabled={!nowClip} onClick={() => nowClip && copy(nowClip.id, watchUrl(videoId, nowClip.start))}>
                    {nowClip && copied === nowClip.id ? "Copied" : "Link"}
                  </Button>
                  {nowClip && marks.some((m) => m.id === nowClip.id) && (
                    <Button size="sm" variant="ghost" onClick={() => persist(anchors, marks.filter((m) => m.id !== nowClip.id))}>
                      Remove
                    </Button>
                  )}
                </div>
                {playerClips.length > 0 && (
                  <div className="mt-auto space-y-2 border-t border-line pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Button size="sm" variant="secondary" onClick={() => playClip(reelSegments(playerClips), 0, null)}>
                        Play reel
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => copy("all", highlightsText(clipPlayer ? tag(clipPlayer) : "All players", gameName, videoId, playerClips))}>
                        {copied === "all" ? "Copied" : "Copy links"}
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busy || mp4Active} onClick={() => makeMp4(clipPlayer, playerClips)}>
                        Make MP4
                      </Button>
                      <Button size="sm" disabled={busy} onClick={() => shareReel(clipPlayer, playerClips)}>
                        {busy ? "Working…" : copied === "reel" ? "Link copied" : "Share reel"}
                      </Button>
                    </div>
                    <p className="text-xs text-foreground-dim">Share reel makes one link anyone can watch, no login. Make MP4 also builds a video file people can save.</p>
                    {mp4 && (
                      <div className="space-y-1 rounded-lg bg-accent/5 p-2.5 text-xs">
                        {mp4.state.status === "done" && mp4.state.url ? (
                          <p className="font-bold text-foreground">
                            The MP4 is ready.{" "}
                            <a href={mp4.state.url} className="underline">
                              Download it
                            </a>
                          </p>
                        ) : mp4.state.status === "failed" ? (
                          <p role="alert" className="font-semibold text-danger">
                            The MP4 did not finish. {mp4.state.error ?? ""}
                          </p>
                        ) : (
                          <p role="status" className="font-bold text-foreground">
                            {mp4.state.status === "working" ? "Cutting the clips" : "Waiting for the MP4 maker to start"}. This usually takes 2 to 4 minutes; you can leave this page and the link will have the video when it is done.
                          </p>
                        )}
                        <p className="break-all text-foreground-dim">
                          Share link:{" "}
                          <button type="button" className="font-semibold underline" onClick={() => copy("mp4", mp4.link)}>
                            {copied === "mp4" ? "Copied" : "Copy"}
                          </button>{" "}
                          {mp4.link}
                        </p>
                      </div>
                    )}
                    {shared && (
                      <p role={shared.ok ? "status" : "alert"} className={cx("break-all text-xs font-semibold", shared.ok ? "text-foreground" : "text-danger")}>
                        {shared.ok ? (
                          <>
                            {shared.text}
                            {copied === "reel" ? " (copied to your clipboard)" : ""}
                          </>
                        ) : (
                          shared.text
                        )}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="min-w-0">
            <div className={cx(cardClass, "flex h-full flex-col gap-3 p-4")}>
              <Eyebrow>{target ? "Now lining up" : moments.length === 0 ? "Line it up" : anchors.length === 0 ? "Step 1" : "Line it up"}</Eyebrow>
              {moments.length === 0 ? (
                <p className="text-sm text-foreground-dim">
                  There is no play-by-play for this game yet, so there are no moments to line up. You can still watch it and add clips by hand on the Highlights tab.
                </p>
              ) : anchors.length === 0 ? (
                <>
                  <p className="text-sm text-foreground">Play the video to the opening tip, pause right as the ball goes up, then tap the button.</p>
                  <Button size="md" block onClick={() => persist(setAnchor(anchors, { sec: 0, at: playerRef.current?.time() ?? now, n: null }), marks)}>
                    Tip-off is here ({clock(now)})
                  </Button>
                </>
              ) : (
                <>
                  {!target && (
                    <>
                      <p className="text-sm text-foreground">
                        {tip ? `Tip-off at ${clock(tip.at)}. ` : ""}{confirmed} of {moments.length} moments lined up.
                      </p>
                      <p className="text-xs text-foreground-dim">
                        {timed
                          ? "The stat entry times help, but pausing and skipping around while you key stats throws them off, so the more plays you pin to the video the tighter every clip gets. "
                          : "This game's stats were imported without entry times, so timing runs off the game clock and stoppages throw it off. Pin a play every few minutes of the game. "}
                        <b>Guide me</b> takes you to the play that helps most; watch it, pause on it, tap <b>It happens now</b>, and it jumps to the next one.
                      </p>
                      <p className="text-xs font-bold text-foreground">
                        {near.near} of {near.total} plays are within 2 minutes of one you pinned
                        {fit ? ` · pinned plays agree with the estimate to about ${Math.max(1, Math.round(fit.typical))}s (worst ${Math.round(fit.worst)}s)` : ""}
                      </p>
                    </>
                  )}
                  {target && (
                    <div className="space-y-2 rounded-lg border border-accent bg-accent/5 p-3">
                      <p className="text-sm font-bold text-foreground">
                        {target.when} · {tag(target.playerId)} · {describe(target, byId)}
                      </p>
                      <p className={cx("text-xs font-bold tabular-nums", mine ? "text-[var(--data-positive)]" : "text-foreground-mute")}>
                        {mine ? `${mine.auto ? "auto · " : "✓ · "}${clock(mine.at)} in video` : est !== null ? `~${clock(est)} in video (estimated)` : "Not placed yet"}
                      </p>
                      {checkReason(moments, anchors, target) && (
                        <p className="text-xs font-bold text-foreground">{checkReason(moments, anchors, target)}</p>
                      )}
                      <p className="text-xs text-foreground-dim">Playing the lead-in now. Pause on the moment it happens, then tap the button. If the clip is nowhere near, scrub to it first.</p>
                      <div className="flex flex-wrap gap-2">
                        {est !== null && (
                          <Button size="sm" variant="secondary" onClick={() => jumpTo(mine ? mine.at : est)}>
                            Replay{mine ? "" : " lead-in"}
                          </Button>
                        )}
                        <Button size="sm" onClick={() => confirmMoment(target)}>
                          It happens now ({clock(now)})
                        </Button>
                        {mine && (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => nudge(target, -1)}>
                              -1s
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => nudge(target, 1)}>
                              +1s
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => persist(dropAnchor(anchors, target.n), marks)}>
                              Undo
                            </Button>
                          </>
                        )}
                        {guided && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                skipped.current.push(target.n);
                                goTo(nextToCheck(moments, anchors, skipped.current), anchors);
                              }}
                            >
                              Skip this one
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setGuided(false)}>
                              Done for now
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="mt-auto flex gap-2 border-t border-line pt-3">
                    {!guided && (
                      <Button size="sm" onClick={checkNext} disabled={confirmed >= moments.length}>
                        Guide me
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => persist(dropAnchor(anchors, null), marks)}>
                      Reset tip-off
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {clipsMode && !clipsBlocked && (
          <section className="space-y-3 @2xl:col-span-2">
            <div className={cx(cardClass, "space-y-3 p-3")}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {withMoments.length > 0 && (
                  <div className="min-w-0 flex-1 basis-48 @2xl:max-w-xs">
                    <Select value={clipsAll ? "all" : who} onChange={(e) => setWho(e.target.value)} aria-label="Player">
                      <option value="all">All players · {clips.length}</option>
                      {withMoments.map(({ p, count }) => (
                        <option key={p.id} value={p.id}>
                          #{p.jersey} {p.name} · {count}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs font-bold uppercase tracking-[0.1em] text-foreground-mute">Length</span>
                  {PACES.map((x) => (
                    <button key={x.pace} type="button" className={chip(pace === x.pace)} aria-pressed={pace === x.pace} onClick={() => setPace(x.pace)}>
                      {x.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-foreground-dim">
                  {paceNow?.pre}s before, {paceNow?.post}s after
                </span>
              </div>
              {moments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {MOMENT_KINDS.map((k) => (
                    <button key={k.kind} type="button" className={chip(kinds.includes(k.kind))} aria-pressed={kinds.includes(k.kind)} onClick={() => toggleKind(k.kind)}>
                      {k.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-foreground-dim">
              <span>
                {playerClips.length} clip{playerClips.length === 1 ? "" : "s"}
              </span>
              <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full border border-[var(--data-positive)] bg-[var(--data-positive)]" /> Lined up
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full border border-foreground-mute" /> Estimated, can start a few seconds off
                </span>
              </span>
            </div>

            <ul className="grid grid-cols-2 gap-1.5 @lg:grid-cols-3 @2xl:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">
              {playerClips.map((c, i) => {
                const active = c.id === nowId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => playClip(playerClips, i, clipIds)}
                      className={cx(
                        "flex min-h-[3.25rem] w-full flex-col justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors",
                        active ? "border-accent bg-accent/10" : "border-line bg-surface hover:border-accent",
                      )}
                    >
                      <span className="block truncate text-sm font-bold text-foreground">{c.label}</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-foreground-mute">
                        <span
                          title={c.confirmed ? "Lined up" : "Estimated"}
                          className={cx("size-1.5 shrink-0 rounded-full border", c.confirmed ? "border-[var(--data-positive)] bg-[var(--data-positive)]" : "border-foreground-mute")}
                        />
                        <span className="truncate">
                          {clipsAll && `${c.playerId ? `#${byId.get(c.playerId)?.jersey ?? "?"}` : "Team"} · `}
                          {c.when}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {playerClips.length === 0 && <li className="col-span-full p-4 text-center text-sm text-foreground-mute">No clips for these filters yet.</li>}
            </ul>

            <details className={cx(cardClass, "p-4")}>
              <summary className="cursor-pointer text-xs font-extrabold uppercase tracking-[0.1em] text-foreground-dim">Add a clip by hand</summary>
              <div className="mt-3 space-y-2">
                <p className="text-xs text-foreground-dim">
                  For a play the stat sheet does not have: a screen, a deflection, a great pass. Pause the video on it, say what it was, and add it{clipPlayer ? ` to ${tag(clipPlayer)}` : " as a team clip. Pick a player first to credit it to them"}.
                </p>
                <Input value={markText} onChange={(e) => setMarkText(e.target.value)} placeholder="Deflection, drive and kick, ..." aria-label="What happened" />
                <Button size="md" block variant="secondary" onClick={() => addMark(clipPlayer)}>
                  Add clip at {clock(now)}
                </Button>
              </div>
            </details>
          </section>
        )}

        {!clipsMode && (
          <section className="space-y-3 @2xl:col-span-2">
            {moments.length > 0 && videoId && (
              <div className={cx(cardClass, "space-y-2.5 p-4")}>
                <Eyebrow>Auto-sync</Eyebrow>
                {!hasLog || !sync ? (
                  <p className="text-xs text-foreground-dim">Needs the game&apos;s stats and a saved video, and the database update for syncing.</p>
                ) : (
                  <>
                    <p className="text-xs text-foreground-dim">
                      Your Mac reads the scoreboard clock in the video and lines the plays up for you. You confirm; anything you pin yourself always wins.
                    </p>
                    {syncing && (
                      <p role="status" className="text-xs font-semibold text-accent">
                        Waiting for your Mac to read the video. On the Mac run: python3 scripts/reel-mp4/local_run.py
                      </p>
                    )}
                    {sync.status === "failed" && <p role="alert" className="text-xs font-semibold text-danger">That did not finish. {sync.error ?? ""}</p>}
                    {sync.status === "done" && proposal && "error" in proposal && <p role="alert" className="text-xs font-semibold text-danger">{proposal.error}</p>}
                    {sync.status === "done" && proposal && !("error" in proposal) && (
                      <p className="text-xs text-foreground">
                        Read the clock {proposal.kept} times and lined up {proposal.placed} of {proposal.total} plays. The rest (the last minute of each period, mostly) need a tap.
                      </p>
                    )}
                    {syncMsg && (
                      <p role={syncMsg.ok ? "status" : "alert"} className={cx("text-xs font-semibold", syncMsg.ok ? "text-[var(--data-positive)]" : "text-danger")}>
                        {syncMsg.text}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {sync.status === "done" && proposal && !("error" in proposal) && proposal.anchors.length > 0 && (
                        <Button size="sm" onClick={applySync}>
                          Apply to {proposal.anchors.length} plays
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" disabled={busy || syncing} onClick={askSync}>
                        {sync.status === "done" || sync.status === "failed" ? "Read again" : "Read the scoreboard"}
                      </Button>
                      {autoCount > 0 && (
                        <Button size="sm" variant="ghost" onClick={clearAuto}>
                          Clear {autoCount} automatic
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {moments.length > 0 && (
              <details className={cx(cardClass, "p-4")}>
                <summary className="cursor-pointer text-xs font-extrabold uppercase tracking-[0.1em] text-foreground-dim">Import timings</summary>
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-foreground-dim">
                    Paste a list of timings worked out elsewhere (for example from reading the scoreboard clock in the video). They line up plays at once and replace any of the same plays you pinned; the rest stay as they are.
                  </p>
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    aria-label="Timings to import"
                    placeholder='[{"n":0,"sec":0,"at":55}, ...]'
                    className="w-full rounded-lg border border-line-strong bg-surface p-3 font-mono text-xs text-foreground"
                  />
                  {importMsg && (
                    <p role={importMsg.ok ? "status" : "alert"} className={cx("text-xs font-semibold", importMsg.ok ? "text-[var(--data-positive)]" : "text-danger")}>
                      {importMsg.text}
                    </p>
                  )}
                  <Button size="md" block variant="secondary" disabled={!importText.trim()} onClick={runImport}>
                    Import timings
                  </Button>
                </div>
              </details>
            )}

            {moments.length > 0 && (
              <>
                <div className={cx(cardClass, "space-y-3 p-3")}>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1 basis-48 @2xl:max-w-xs">
                      <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Player">
                        <option value="all">Everyone</option>
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.jersey} {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MOMENT_KINDS.map((k) => (
                      <button key={k.kind} type="button" className={chip(kinds.includes(k.kind))} aria-pressed={kinds.includes(k.kind)} onClick={() => toggleKind(k.kind)}>
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-foreground-dim">
                  <span>
                    {shown.length} play{shown.length === 1 ? "" : "s"}
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full border border-[var(--data-positive)] bg-[var(--data-positive)]" /> Lined up
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full border border-foreground-mute" /> Estimated
                    </span>
                  </span>
                </div>

                <ul className="grid grid-cols-2 gap-1.5 @lg:grid-cols-3 @2xl:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">
                  {shown.map((m) => {
                    const itemMine = anchors.find((a) => a.n === m.n);
                    const itemEst = placeMoment(moments, anchors, m);
                    const active = selected === m.n;
                    return (
                      <li key={m.n}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelected(active ? null : m.n);
                            if (!active && itemEst !== null) jumpTo(itemMine ? itemMine.at : itemEst);
                          }}
                          className={cx(
                            "flex min-h-[4.25rem] w-full flex-col justify-center gap-0.5 rounded-xl border px-2.5 py-1.5 text-left transition-colors",
                            active ? "border-accent bg-accent/10" : "border-line bg-surface hover:border-accent",
                          )}
                        >
                          <span className="block truncate text-sm font-bold text-foreground">{tag(m.playerId)}</span>
                          <span className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-foreground-mute">
                            <span
                              title={itemMine ? (itemMine.auto ? "Lined up automatically" : "Lined up") : "Estimated"}
                              className={cx("size-1.5 shrink-0 rounded-full border", itemMine ? "border-[var(--data-positive)] bg-[var(--data-positive)]" : "border-foreground-mute")}
                            />
                            <span className="truncate">
                              {m.when} · {describe(m, byId)}
                            </span>
                          </span>
                          <span className={cx("truncate text-[11px] font-bold tabular-nums", itemMine ? "text-[var(--data-positive)]" : "text-foreground-mute")}>
                            {itemMine ? `${itemMine.auto ? "auto · " : ""}${clock(itemMine.at)} in video` : itemEst !== null ? `~${clock(itemEst)} in video` : "not placed yet"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {shown.length === 0 && <li className="col-span-full p-4 text-center text-sm text-foreground-mute">Nothing matches those filters.</li>}
                </ul>
              </>
            )}
          </section>
        )}
      </div>

      <div className="flex items-center justify-between pt-2 text-xs text-foreground-mute">
          <span role="status" className={save !== "idle" && save !== "saving" && save !== "saved" ? "font-semibold text-danger" : undefined}>
            {saveText}
          </span>
          <a href={watchUrl(videoId, 0)} target="_blank" rel="noopener noreferrer" className="underline">
            Open on YouTube
          </a>
        </div>
        <ConfirmDelete
          label="Remove this film"
          question="Remove the film link, the lined-up moments and any clips you added by hand? The stats are not touched."
          busy={busy}
          onConfirm={removeFilm}
        />
    </div>
  );
}

function describe(m: Moment, byId: Map<string, FilmPlayerInfo>): string {
  const w = m.withId ? byId.get(m.withId) : null;
  const short = w ? `#${w.jersey} ${w.name}` : null;
  if (m.kind === "assist") return short ? `Assist to ${short}` : "Assist";
  if (short && (m.kind === "three" || m.kind === "bucket" || m.kind === "putback")) return `${m.label}, assisted by ${short}`;
  return m.label;
}
