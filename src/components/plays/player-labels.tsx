"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { listRosterChoicesAction } from "@/app/actions/play-roster";
import { Sheet } from "@/components/ui/sheet";
import { haptic } from "@/lib/haptics";
import { applyTokens, LABEL_MODES, resolveTokenLabels, spokenToken, type LabelMode, type RosterChoice, type TokenAssign, type TokenLabels } from "@/lib/plays/tokens";
import { OFFENSE_IDS } from "@/lib/plays/types";

type Saved = { mode: LabelMode; assign: TokenAssign };
const EMPTY: Saved = { mode: "numbers", assign: {} };

type Ctx = {
  labels: TokenLabels;
  mode: LabelMode;
  /** Swaps O1 to O5 in written text for what the coach chose to see. */
  say: (text: string) => string;
  openSheet: (opener: HTMLElement) => void;
};

const PlayerLabelsContext = createContext<Ctx>({ labels: {}, mode: "numbers", say: (t) => t, openSheet: () => {} });

/** What every court under it draws on the five offensive tokens. Outside a provider nothing changes: plain numbers. */
export const usePlayerLabels = () => useContext(PlayerLabelsContext);

const keyFor = (teamId: string) => `hl-play-labels-${teamId}`;
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function parse(raw: string | null): Saved {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as Saved;
    return v && LABEL_MODES.some((m) => m.mode === v.mode) ? { mode: v.mode, assign: v.assign ?? {} } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function read(teamId: string): string {
  try {
    return window.localStorage.getItem(keyFor(teamId)) ?? "";
  } catch {
    return "";
  }
}

/** Remembers on this device how a team wants its players shown, and loads the roster the first time it is needed. */
export function PlayerLabelsProvider({ teamId, children }: { teamId: string; children: ReactNode }) {
  const raw = useSyncExternalStore(subscribe, () => read(teamId), () => "");
  const saved = useMemo(() => parse(raw), [raw]);
  const [roster, setRoster] = useState<RosterChoice[] | null>(null);
  const [sheet, setSheet] = useState<{ opener: HTMLElement } | null>(null);
  const wantsRoster = saved.mode !== "numbers" || sheet !== null;

  useEffect(() => {
    if (!wantsRoster || roster) return;
    let live = true;
    listRosterChoicesAction(teamId).then((r) => live && setRoster(r));
    return () => {
      live = false;
    };
  }, [wantsRoster, roster, teamId]);

  const save = useCallback(
    (next: Saved) => {
      try {
        window.localStorage.setItem(keyFor(teamId), JSON.stringify(next));
      } catch {
        // Private browsing: the choice just lasts until the page reloads.
      }
      listeners.forEach((l) => l());
    },
    [teamId]
  );

  const value = useMemo<Ctx>(() => {
    const people = roster ?? [];
    return {
      mode: saved.mode,
      labels: resolveTokenLabels(saved.mode, saved.assign, people),
      say: (text) => applyTokens(text, (spot) => spokenToken(spot, saved.mode, saved.assign, people)),
      openSheet: (opener) => setSheet({ opener }),
    };
  }, [saved, roster]);

  return (
    <PlayerLabelsContext.Provider value={value}>
      {children}
      {sheet && <LabelsSheet saved={saved} roster={roster} onSave={save} onClose={() => setSheet(null)} opener={sheet.opener} />}
    </PlayerLabelsContext.Provider>
  );
}

function LabelsSheet({ saved, roster, onSave, onClose, opener }: { saved: Saved; roster: RosterChoice[] | null; onSave: (s: Saved) => void; onClose: () => void; opener: HTMLElement }) {
  const people = roster ?? [];
  return (
    <Sheet title="Who is on the court" onClose={onClose} opener={opener}>
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Show players as</p>
          <div className="flex gap-1.5" role="group" aria-label="Show players as">
            {LABEL_MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                aria-pressed={saved.mode === m.mode}
                onClick={() => {
                  haptic("tap");
                  onSave({ ...saved, mode: m.mode });
                }}
                className={`min-h-9 flex-1 rounded-lg border px-2 text-sm font-extrabold ${saved.mode === m.mode ? "border-accent bg-accent/10 text-accent" : "border-line bg-raised text-foreground-dim"}`}
              >
                {m.name}
              </button>
            ))}
          </div>
        </div>
        {saved.mode !== "numbers" && (
          <div>
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Who plays each spot</p>
            {roster === null ? (
              <p className="text-sm text-foreground-dim">Loading the roster…</p>
            ) : people.length === 0 ? (
              <p className="text-sm text-foreground-dim">No players on this roster yet. Add them from the team page.</p>
            ) : (
              <ul className="space-y-1.5">
                {OFFENSE_IDS.map((spot) => (
                  <li key={spot} className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#dc2626] text-sm font-extrabold text-white">{spot.slice(1)}</span>
                    <select
                      value={saved.assign[spot] ?? ""}
                      onChange={(e) => onSave({ ...saved, assign: { ...saved.assign, [spot]: e.target.value || undefined } })}
                      aria-label={`Player for spot ${spot.slice(1)}`}
                      className="min-h-9 w-full rounded-lg border border-line bg-raised px-2 text-sm text-foreground"
                    >
                      <option value="">Just the number</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.jersey ? `#${p.jersey} ` : ""}
                          {p.first}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="text-xs text-foreground-mute">This only changes what you see here. The play, the PDF and the shared link still use 1 to 5.</p>
      </div>
    </Sheet>
  );
}
