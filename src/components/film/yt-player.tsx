"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

interface YTPlayer {
  getCurrentTime(): number;
  seekTo(sec: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
  loadVideoById(o: { videoId: string; startSeconds: number; endSeconds?: number }): void;
  destroy(): void;
}

interface YTApi {
  Player: new (
    el: HTMLElement,
    o: {
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: { onReady: () => void; onStateChange: (e: { data: number }) => void; onError: (e: { data: number }) => void };
    },
  ) => YTPlayer;
}

type YTWindow = Window & { YT?: YTApi; onYouTubeIframeAPIReady?: () => void };

let apiPromise: Promise<YTApi> | null = null;

function loadApi(): Promise<YTApi> {
  const w = window as YTWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(w.YT as YTApi);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export const YT_ENDED = 0;
export const YT_PLAYING = 1;

export interface FilmPlayer {
  time(): number;
  seek(sec: number, play?: boolean): void;
  toggle(): void;
  playClip(start: number, end: number, video?: string): void;
}

/** The YouTube player for one video, with just what clip review needs. */
export const YtPlayer = forwardRef<
  FilmPlayer,
  { videoId: string; flat?: boolean; onEnded: () => void; onError: (code: number) => void; onState: (playing: boolean) => void }
>(function YtPlayer({ videoId, flat, onEnded, onError, onState }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const handlers = useRef({ onEnded, onError, onState });
  useEffect(() => {
    handlers.current = { onEnded, onError, onState };
  });

  useImperativeHandle(ref, () => ({
    time: () => player.current?.getCurrentTime?.() ?? 0,
    seek: (sec, play = true) => {
      const p = player.current;
      if (!p) return;
      p.seekTo(Math.max(0, sec), true);
      if (play) p.playVideo();
      else p.pauseVideo();
    },
    toggle: () => {
      const p = player.current;
      if (!p) return;
      if (p.getPlayerState() === YT_PLAYING) p.pauseVideo();
      else p.playVideo();
    },
    playClip: (start, end, video) => player.current?.loadVideoById({ videoId: video ?? videoId, startSeconds: start, endSeconds: end }),
  }));

  useEffect(() => {
    // Reached by an in-app link, this page still has the isolation of the page before it, which blocks YouTube (next.config.ts);
    // a full reload brings the headers this page is meant to have.
    if (window.crossOriginIsolated) {
      window.location.reload();
      return;
    }
    let dead = false;
    const host = document.createElement("div");
    wrap.current?.appendChild(host);
    loadApi().then((YT) => {
      if (dead) return;
      player.current = new YT.Player(host, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {},
          onStateChange: (e) => {
            handlers.current.onState(e.data === YT_PLAYING);
            if (e.data === YT_ENDED) handlers.current.onEnded();
          },
          onError: (e) => handlers.current.onError(e.data),
        },
      });
    });
    return () => {
      dead = true;
      try {
        player.current?.destroy();
      } catch {
        // the iframe is already gone
      }
      player.current = null;
      host.remove();
    };
  }, [videoId]);

  return <div ref={wrap} className={`aspect-video w-full overflow-hidden bg-black [&>*]:h-full [&>*]:w-full${flat ? "" : " rounded-xl"}`} />;
});
