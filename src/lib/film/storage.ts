/** How much of the free file storage the highlight MP4s may use, and the arithmetic around it. */

import { reelSegments } from "./clips";

/** Our own ceiling, well under the 1 GB the free plan allows, so the project never nears the real limit. */
export const REEL_CAP_BYTES = 600_000_000;
/** The most one MP4 will weigh (the cutting job aims for this). */
export const MP4_MAX_BYTES = 25_000_000;
/** Days an MP4 file stays before the daily cleanup removes it, unless kept. */
export const MP4_KEEP_DAYS = 30;

const TITLE_CARD_SECONDS = 2.5;
/** Video plus audio bitrate the cutting job uses on short reels. */
const BYTES_PER_SECOND = (3_000_000 + 128_000) / 8;

/** Running time of the finished video: the merged stretches plus the title card. */
export function reelSeconds(clips: { start: number; end: number; label: string; v?: string }[]): number {
  return Math.round(TITLE_CARD_SECONDS + reelSegments(clips).reduce((n, s) => n + (s.end - s.start), 0));
}

/** What a reel of this length is expected to weigh as an MP4. */
export function estimateMp4Bytes(seconds: number): number {
  return Math.min(Math.round(MP4_MAX_BYTES * 0.95), Math.round(seconds * BYTES_PER_SECOND));
}

export const mb = (bytes: number) => Math.round(bytes / 1_000_000);

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export interface StorageReel {
  mp4Status: string;
  bytes: number | null;
}

/** Bytes counted against the cap. A file still being made is counted at its largest so the cap can not be overshot. */
export function usedBytes(reels: StorageReel[]): number {
  return reels.reduce((n, r) => {
    if (r.mp4Status === "queued" || r.mp4Status === "working") return n + (r.bytes ?? MP4_MAX_BYTES);
    return n + (r.mp4Status === "done" ? (r.bytes ?? MP4_MAX_BYTES) : 0);
  }, 0);
}

export type Fullness = "ok" | "close" | "full";

export function fullness(used: number): Fullness {
  if (used + MP4_MAX_BYTES > REEL_CAP_BYTES) return "full";
  return used >= REEL_CAP_BYTES * 0.8 ? "close" : "ok";
}

/** True when there is still room for one more MP4. */
export const hasRoom = (used: number) => used + MP4_MAX_BYTES <= REEL_CAP_BYTES;
