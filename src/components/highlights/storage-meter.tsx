import { fullness, mb, REEL_CAP_BYTES } from "@/lib/film/storage";

export interface MeterGame {
  id: string;
  label: string;
  color: string;
  /** Bytes of MP4 this game's reels use. */
  bytes: number;
  /** Bytes of that which are about to be deleted. */
  going: number;
}

/** The iCloud-style bar: one colored stretch per game, what is free at the end, and a preview of what a delete frees. */
export function StorageMeter({ games, used, going }: { games: MeterGame[]; used: number; going: number }) {
  const after = used - going;
  const pct = (b: number) => `${Math.min(100, (b / REEL_CAP_BYTES) * 100)}%`;
  const state = fullness(after);
  const note =
    going > 0
      ? `After deleting: ${mb(after)} of ${mb(REEL_CAP_BYTES)} MB used, ${mb(REEL_CAP_BYTES - after)} MB free.`
      : state === "full"
        ? "Storage is full. Delete a reel to make a new MP4."
        : state === "close"
          ? "Getting close to the cap. Clear out old reels soon."
          : `New MP4s pause at ${mb(REEL_CAP_BYTES)} MB so the free plan's 1 GB is never reached.`;

  return (
    <section aria-label="Reel storage" className="space-y-2.5 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-foreground-mute">Reel storage</h2>
        <p className="text-sm font-bold tabular-nums text-foreground">
          {mb(used)} <span className="font-semibold text-foreground-mute">of {mb(REEL_CAP_BYTES)} MB</span>
        </p>
      </div>
      <div
        role="img"
        aria-label={`${mb(used)} of ${mb(REEL_CAP_BYTES)} megabytes used`}
        className="flex h-4 overflow-hidden rounded-full border border-line bg-raised"
      >
        {games.map((g) => (
          <span key={g.id} className="block h-full transition-[width] duration-300" style={{ width: pct(g.bytes - g.going), background: g.color }} />
        ))}
        {games.map((g) =>
          g.going > 0 ? <span key={`${g.id}-going`} className="block h-full transition-[width] duration-300" style={{ width: pct(g.going), background: g.color, opacity: 0.3 }} /> : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground-dim">
        {games
          .filter((g) => g.bytes > 0)
          .map((g) => (
            <li key={g.id} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: g.color }} />
              {g.label} <span className="tabular-nums text-foreground-mute">{mb(g.bytes)} MB</span>
            </li>
          ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[3px] border border-line-strong bg-raised" />
          Free <span className="tabular-nums text-foreground-mute">{mb(Math.max(0, REEL_CAP_BYTES - used))} MB</span>
        </li>
      </ul>
      <p className={`text-xs font-semibold ${going > 0 ? "text-danger" : state === "ok" ? "text-foreground-dim" : "text-accent"}`}>{note}</p>
    </section>
  );
}
