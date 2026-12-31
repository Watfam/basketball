"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card, Eyebrow } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { importStarredAction, setStarredAction } from "@/app/actions/starred";
import { hidePlaysAction, restorePlaysAction } from "@/app/actions/hidden-plays";
import { PlayThumbnail } from "@/components/plays/play-thumbnail";
import { PlayViewer } from "@/components/plays/play-viewer";
import { PLAY_CATEGORY_LABEL, type LibraryPlay, type PlayCategory } from "@/lib/plays/library";
import { applyPlayOrder, swapInOrder } from "@/lib/plays/play-order";
import { saveTeamPlayOrderAction } from "@/app/actions/play-order";

type TabKey = "offenseSystem" | "offense" | "situations" | "defenseSystem" | "defense" | "starred" | "hidden";
const TABS: { key: TabKey; label: string; categories: PlayCategory[] | null }[] = [
  { key: "offenseSystem", label: "Offensive System", categories: ["offenseSystem"] },
  { key: "offense", label: "Offense", categories: ["man", "zone"] },
  { key: "situations", label: "Situations", categories: ["blob", "slob", "fullCourt", "late"] },
  { key: "defenseSystem", label: "Defensive System", categories: ["defenseSystem"] },
  { key: "defense", label: "Defense", categories: ["defense"] },
  { key: "starred", label: "Starred", categories: null },
  { key: "hidden", label: "Hidden", categories: null },
];
const TAB_KEYS = TABS.map((t) => t.key);
/** Every real category, in the same order they're grouped in TABS — Starred can hold any of them, unlike a single group's own tab. */
const ALL_CATEGORIES = TABS.flatMap((t) => t.categories ?? []) as PlayCategory[];

function tabFromParam(v: string | null): TabKey {
  return (TAB_KEYS as string[]).includes(v ?? "") ? (v as TabKey) : "offense";
}

function chipFromParam(v: string | null, tab: TabKey): "all" | PlayCategory {
  const cats = tab === "starred" ? ALL_CATEGORIES : TABS.find((t) => t.key === tab)?.categories ?? [];
  return v && (cats as string[]).includes(v) ? (v as PlayCategory) : "all";
}

/**
 * "ZONE" alone doesn't say whether that's an offense or a defense — fine
 * inside a tab/chip you already picked, not fine on Starred or a search
 * result, where plays from every group sit mixed together with no
 * section heading to supply that context. Collapses to just the category
 * ("Defense") when the group and the category read the same.
 */
function groupedCategoryLabel(cat: PlayCategory): string {
  const group = TABS.find((t) => t.categories?.includes(cat));
  const groupLabel = group?.label ?? "";
  const catLabel = PLAY_CATEGORY_LABEL[cat];
  return groupLabel && groupLabel !== catLabel ? `${groupLabel} · ${catLabel}` : catLabel;
}

const WIDE_QUERY = "(min-width: 1100px)";

/** True on iPad landscape and wider — where the list and a live play preview sit side by side. Matches the `wide:` Tailwind breakpoint. */
function useIsWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(WIDE_QUERY);
      mql.addEventListener("change", notify);
      return () => mql.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false
  );
}

function starKey(teamId: string) {
  return `plays-starred-${teamId}`;
}

function parseStarred(raw: string | null): Set<string> {
  try {
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function StarIcon({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </svg>
  );
}

function matches(p: LibraryPlay, q: string): boolean {
  const hay = `${p.name} ${p.vs} ${p.about} ${p.source ?? ""} ${PLAY_CATEGORY_LABEL[p.category]}`.toLowerCase();
  return hay.includes(q);
}

function ChevronIcon({ dir, className }: { dir: "left" | "right"; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "right" ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
    </svg>
  );
}

/**
 * A horizontally scrolling row (category tabs, filter chips) gives no hint that more sits off-screen
 * once the visible items happen to fit without obviously running off the edge — a flat edge reads as
 * "that's everything," not "swipe for more." A soft mask-fade alone turned out too subtle here (the
 * pill background and the page background are close enough in tone that the fade barely registered),
 * so this pairs a solid chevron badge — real contrast, unmissable regardless of the row's own colors
 * — with a short opaque-to-transparent scrim behind it, on whichever edge still has content past it.
 * A wrapper component, not a hook, so the ref never leaves this component's own render. Callers pass
 * the inner scrollable row's own classes (not the outer bleed margin — this owns that itself, so the
 * chevrons line up with the true bled edge rather than the unbled content column).
 */
function ScrollHintRow({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      setEdges({
        start: el.scrollLeft > 1,
        end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // Not just window resize — the body's own custom font (Archivo) finishing its load reflows this
    // row's text width well after mount, with no resize event of its own to catch it. A ResizeObserver
    // on the row itself reacts to that reflow directly, instead of trusting whatever scrollWidth looked
    // like at the first measurement.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    document.fonts?.ready.then(update);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="relative -mx-4">
      <div ref={ref} className={className}>
        {children}
      </div>
      {edges.start && (
        <div className="pointer-events-none absolute inset-y-0 left-0 flex w-12 items-center bg-gradient-to-r from-background via-background/90 to-transparent pl-1">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
            <ChevronIcon dir="left" className="h-3.5 w-3.5" />
          </span>
        </div>
      )}
      {edges.end && (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-12 items-center justify-end bg-gradient-to-l from-background via-background/90 to-transparent pr-1">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
            <ChevronIcon dir="right" className="h-3.5 w-3.5" />
          </span>
        </div>
      )}
    </div>
  );
}

export function PlaybookBrowser({
  teamId,
  plays: serverPlays,
  canReorder = false,
  initialStarred,
  hiddenPlays = [],
  customPlays = [],
}: {
  teamId: string;
  plays: LibraryPlay[];
  canReorder?: boolean;
  /** The team's saved starred list (migration 0034) — the server reads it so the first paint already has it, no flash of an empty Starred tab. */
  initialStarred: string[];
  /** Plays this team has hidden from its playbook (migration 0035) — kept out of `plays`, shown only on the Hidden tab so they can be restored. */
  hiddenPlays?: LibraryPlay[];
  /** A team's own plays, built from scratch in the designer (migration 0049) — not based on any library play, so they get their own tab instead of sitting under a category. */
  customPlays?: LibraryPlay[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isWide = useIsWide();
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const [tab, setTab] = useState<TabKey>(() => tabFromParam(searchParams.get("tab")));
  const [chip, setChip] = useState<"all" | PlayCategory>(() => chipFromParam(searchParams.get("chip"), tabFromParam(searchParams.get("tab"))));
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [starred, setStarred] = useState<Set<string>>(() => new Set(initialStarred));

  // One-shot migration off the old per-phone storage: stars used to live only in localStorage
  // (per device, gone on a new phone, invisible to an assistant coach). The first time a device
  // with an old list opens the playbook, push that list up to the team's own table (additive — it
  // never un-stars anything already saved), fold it into this screen immediately, and clear the
  // key so it can't re-import. Harmless no-op on every device that never had one.
  useEffect(() => {
    let legacy: string[] = [];
    try {
      legacy = [...parseStarred(window.localStorage.getItem(starKey(teamId)))];
    } catch {
      return;
    }
    if (!legacy.length) return;
    // Fold the old list into this screen only once the server has it — a one-time migration doesn't
    // need to be optimistic, and keeping the setState inside the completion callback (not the effect
    // body) is what react-hooks/set-state-in-effect is asking for.
    importStarredAction(teamId, legacy).then((res) => {
      if (res.error) return;
      setStarred((prev) => new Set([...prev, ...legacy]));
      try {
        window.localStorage.removeItem(starKey(teamId));
      } catch {
        // storage unavailable — nothing to clear
      }
    });
  }, [teamId]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Select mode: pick several plays, then hide them all (or, on the Hidden tab, restore them) in one save.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  function endSelecting() {
    setSelecting(false);
    setSelected(new Set());
    setBulkError(null);
  }

  function toggleSelected(id: string) {
    haptic("tap");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setGroupSelected(ids: string[], on: boolean) {
    haptic("tap");
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function applyBulk() {
    if (!selected.size || bulkBusy) return;
    haptic("tap");
    setBulkBusy(true);
    setBulkError(null);
    const ids = [...selected];
    const res = tab === "hidden" ? await restorePlaysAction(teamId, ids) : await hidePlaysAction(teamId, ids);
    setBulkBusy(false);
    if (res.error) {
      setBulkError(res.error);
      return;
    }
    if (tab === "hidden" && ids.length >= hiddenPlays.length) setTab("offense");
    endSelecting();
  }

  // Reordering within a category is a change to the TEAM's saved order (migration 0032), so it
  // needs to survive a refresh, not just live in this component's state — but saving is a network
  // round trip, and the arrow tap should feel instant. orderOverride is the optimistic client-side
  // order; it's cleared once the server round-trip actually lands (revalidatePath then hands back
  // the new serverPlays, at which point serverPlays itself already reflects the save).
  const [reordering, setReordering] = useState(false);
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);
  const [orderSaveError, setOrderSaveError] = useState<string | null>(null);
  const allPlays = useMemo(() => (orderOverride ? applyPlayOrder(serverPlays, orderOverride) : serverPlays), [serverPlays, orderOverride]);

  function moveWithinGroup(groupPlays: LibraryPlay[], id: string, dir: -1 | 1) {
    const i = groupPlays.findIndex((p) => p.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= groupPlays.length) return;
    haptic("tap");
    const currentFullOrder = allPlays.map((p) => p.id);
    const newOrder = swapInOrder(currentFullOrder, id, groupPlays[j].id);
    setOrderOverride(newOrder);
    setOrderSaveError(null);
    saveTeamPlayOrderAction(teamId, newOrder).then((res) => {
      if (res.error) setOrderSaveError(res.error);
    });
  }

  // Mirrors the current tab/chip/search into the URL (replacing, never pushing a new history entry)
  // so "View play" → the coach's own Back out of the play round-trips to this exact filtered,
  // scrolled view via router.back() — not a fresh list reset to the defaults. Debounced so typing a
  // search doesn't replace the URL on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => {
      const params = new URLSearchParams();
      if (tab !== "offense") params.set("tab", tab);
      if (chip !== "all") params.set("chip", chip);
      if (query.trim()) params.set("q", query);
      const qs = params.toString();
      const target = qs ? `${pathname}?${qs}` : pathname;
      const current = `${pathname}${window.location.search}`;
      if (target !== current) router.replace(target, { scroll: false });
    }, 250);
    return () => clearTimeout(id);
  }, [tab, chip, query, pathname, router]);

  // Optimistic: the star flips on the tap, the save happens behind it, and only an actual error
  // puts it back — a round trip on every star would make game-night prep feel laggy.
  function toggleStar(id: string) {
    haptic("tap");
    const wasStarred = starred.has(id);
    setStarred((prev) => {
      const next = new Set(prev);
      if (wasStarred) next.delete(id);
      else next.add(id);
      return next;
    });
    setStarredAction(teamId, id, !wasStarred).then((res) => {
      if (!res.error) return;
      setStarred((prev) => {
        const next = new Set(prev);
        if (wasStarred) next.add(id);
        else next.delete(id);
        return next;
      });
    });
  }

  function toggleExpanded(id: string) {
    haptic("tap");
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const activeTab = TABS.find((t) => t.key === tab) ?? TABS[0];
  const q = query.trim().toLowerCase();

  // Every filter is available from everywhere now (not just Man/Zone on Offense, BLOB/SLOB only on
  // Situations, etc.) — a coach's own plays and the library ones sit in one list, and any category chip
  // can narrow it down regardless of which tab picked the list's default grouping.
  const chipCategories = tab === "hidden" ? null : ALL_CATEGORIES;
  const customIds = useMemo(() => new Set(customPlays.map((p) => p.id)), [customPlays]);
  // The library plays and a team's own, from-scratch plays, as one pool to browse, search and star —
  // "My Plays" isn't a separate place; a custom play just sits wherever its own category puts it.
  const everyPlay = useMemo(() => [...allPlays, ...customPlays], [allPlays, customPlays]);

  const groups = useMemo(() => {
    if (q) {
      const results = everyPlay.filter((p) => matches(p, q));
      return results.length ? [{ label: `Search results`, plays: results }] : [];
    }
    if (tab === "starred") {
      const results = everyPlay.filter((p) => starred.has(p.id) && (chip === "all" || p.category === chip));
      return results.length ? [{ label: "Starred", plays: results }] : [];
    }
    if (tab === "hidden") return hiddenPlays.length ? [{ label: "Hidden", plays: hiddenPlays }] : [];
    const cats = activeTab.categories ?? [];
    const visibleCats = chip === "all" ? cats : [chip as PlayCategory];
    return visibleCats
      .map((cat) => ({ label: PLAY_CATEGORY_LABEL[cat], plays: everyPlay.filter((p) => p.category === cat) }))
      .filter((g) => g.plays.length > 0);
  }, [q, tab, chip, starred, activeTab, everyPlay, hiddenPlays]);

  // The play shown in the split pane: the one last tapped if it is still in this list, else the first.
  const visiblePlays = groups.flatMap((g) => g.plays);
  const focusedPlay = visiblePlays.find((p) => p.id === focusedId) ?? visiblePlays[0] ?? null;
  const showPane = isWide && focusedPlay !== null;

  return (
    // Flex, not grid: Safari on iPad does not reliably keep a `sticky` child pinned when it is a CSS
    // grid item, so the preview pane here would stay stuck exactly where you were on page load and lose
    // track of the viewport the moment you scrolled the list and picked a play further down it.
    <div className={showPane ? "flex items-start gap-6" : ""}>
    <div className={showPane ? "w-96 shrink-0 space-y-4" : "space-y-4"}>
      <ButtonLink href={`/teams/${teamId}/plays/designer?custom=new`} size="md" block onClick={() => haptic("tap")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        New play
      </ButtonLink>

      <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-mute" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search all plays"
          aria-label="Search plays"
          className="w-full rounded-xl border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
        />
      </div>

      {!q && (
        <>
          <ScrollHintRow className="flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            {TABS.filter((t) => t.key !== "hidden" || hiddenPlays.length > 0 || tab === "hidden").map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  haptic("tap");
                  // Hide and restore are different actions, so a selection never carries across the Hidden tab's edge.
                  if (t.key === "hidden" || tab === "hidden") {
                    setSelected(new Set());
                    setBulkError(null);
                  }
                  setTab(t.key);
                  setChip("all");
                }}
                aria-current={tab === t.key}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide transition-colors ${
                  tab === t.key ? "bg-foreground text-background" : "bg-raised text-foreground-dim hover:text-foreground"
                }`}
              >
                {t.key === "hidden" ? `${t.label} · ${hiddenPlays.length}` : t.label}
              </button>
            ))}
          </ScrollHintRow>

          {chipCategories && chipCategories.length > 1 && (
            <ScrollHintRow className="flex gap-1.5 overflow-x-auto px-4 pb-0.5">
              {(["all", ...chipCategories] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setChip(c);
                  }}
                  aria-pressed={chip === c}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold whitespace-nowrap ${
                    chip === c ? "border-foreground bg-foreground text-background" : "border-line-strong bg-surface text-foreground-dim"
                  }`}
                >
                  {c === "all" ? "All" : PLAY_CATEGORY_LABEL[c]}
                </button>
              ))}
            </ScrollHintRow>
          )}
        </>
      )}

      {canReorder && groups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {!q && tab !== "starred" && tab !== "hidden" && !selecting && (
            <Button variant={reordering ? "primary" : "secondary"} size="sm" onClick={() => setReordering((v) => !v)}>
              {reordering ? "Done reordering" : "Reorder"}
            </Button>
          )}
          {!reordering && (
            <Button
              variant={selecting ? "primary" : "secondary"}
              size="sm"
              onClick={() => {
                haptic("tap");
                if (selecting) endSelecting();
                else setSelecting(true);
              }}
            >
              {selecting ? "Cancel" : tab === "hidden" ? "Select to restore" : "Select"}
            </Button>
          )}
          {orderSaveError && <span className="text-xs font-bold text-danger">{orderSaveError}</span>}
        </div>
      )}

      {selecting && selected.size === 0 && !bulkError && (
        <p className="text-xs font-semibold text-foreground-dim">
          {tab === "hidden"
            ? "Tap the plays you want back in the playbook."
            : "Tap the plays you will not run. Hidden plays leave the playbook, Share and the PDF, and you can bring them back from the Hidden tab."}
        </p>
      )}

      {groups.length === 0 && (
        <p className="py-10 text-center text-sm text-foreground-mute">
          {q
            ? "No plays match that search."
            : tab === "starred"
              ? "No starred plays yet. Star a play to pull it up fast on game night."
              : tab === "hidden"
                ? "Nothing is hidden."
                : "Nothing here yet."}
        </p>
      )}

      {groups.map((g) => (
        <section key={g.label}>
          <div className="flex items-center justify-between gap-3">
            <Eyebrow>
              {g.label} · {g.plays.length}
            </Eyebrow>
            {selecting && (
              <button
                type="button"
                onClick={() => {
                  const ids = g.plays.map((gp) => gp.id);
                  setGroupSelected(ids, !ids.every((id) => selected.has(id)));
                }}
                className="text-xs font-extrabold uppercase tracking-wide text-accent"
              >
                {g.plays.every((gp) => selected.has(gp.id)) ? "Clear all" : "Select all"}
              </button>
            )}
          </div>
          <div className="mt-2 space-y-3">
            {g.plays.map((p, i) => {
              const isStarred = starred.has(p.id);
              const isOpen = expanded.has(p.id);
              const isPicked = selected.has(p.id);
              return (
                <Card
                  key={p.id}
                  className={`overflow-hidden p-0 ${selecting ? `cursor-pointer ${isPicked ? "ring-2 ring-accent" : ""}` : showPane ? `cursor-pointer ${focusedPlay?.id === p.id ? "ring-2 ring-accent" : ""}` : ""}`}
                  {...(selecting
                    ? {
                        role: "checkbox",
                        "aria-checked": isPicked,
                        "aria-label": p.name,
                        tabIndex: 0,
                        onClick: () => toggleSelected(p.id),
                        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
                          if (e.key === " " || e.key === "Enter") {
                            e.preventDefault();
                            toggleSelected(p.id);
                          }
                        },
                      }
                    : showPane
                      ? {
                          onClick: (e: MouseEvent<HTMLDivElement>) => {
                            if ((e.target as HTMLElement).closest("a,button")) return;
                            haptic("tap");
                            setFocusedId(p.id);
                          },
                        }
                      : {})}
                >
                  {reordering && customIds.has(p.id) ? (
                    <div className="flex items-center gap-2 border-b border-line bg-raised px-3 py-2">
                      <span className="flex-1 truncate text-xs font-bold text-foreground-dim">{p.name}</span>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-foreground-mute">Your own — order unaffected</span>
                    </div>
                  ) : reordering && (
                    <div className="flex items-center gap-2 border-b border-line bg-raised px-3 py-2">
                      <span className="flex-1 truncate text-xs font-bold text-foreground-dim">{p.name}</span>
                      <button
                        type="button"
                        aria-label={`Move ${p.name} up`}
                        disabled={i === 0}
                        onClick={() => moveWithinGroup(g.plays, p.id, -1)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong text-foreground-dim disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${p.name} down`}
                        disabled={i === g.plays.length - 1}
                        onClick={() => moveWithinGroup(g.plays, p.id, 1)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong text-foreground-dim disabled:opacity-30"
                      >
                        ▼
                      </button>
                    </div>
                  )}
                  <div className="relative h-28 w-full">
                    <PlayThumbnail frames={p.frames} />
                    {selecting ? (
                      <span
                        aria-hidden
                        className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                          isPicked ? "border-accent bg-accent text-on-accent" : "border-white bg-black/45 text-transparent"
                        }`}
                      >
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleStar(p.id)}
                        aria-pressed={isStarred}
                        aria-label={isStarred ? "Unstar this play" : "Star this play"}
                        className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/70"
                      >
                        <StarIcon filled={isStarred} className={`h-4 w-4 ${isStarred ? "text-accent" : ""}`} />
                      </button>
                    )}
                    {p.videoUrl && !selecting && (
                      <a
                        href={p.videoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white backdrop-blur hover:bg-black/70"
                      >
                        <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor" aria-hidden><path d="M6 4 20 12 6 20Z" /></svg>
                        Film
                      </a>
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[15px] font-bold text-foreground">{p.name}</h3>
                      <span className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">
                        {q || tab === "starred" ? groupedCategoryLabel(p.category) : PLAY_CATEGORY_LABEL[p.category]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-foreground-dim">{p.vs}</p>

                    {!selecting && (
                    <button
                      type="button"
                      onClick={() => toggleExpanded(p.id)}
                      aria-expanded={isOpen}
                      className="mt-3 flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide text-accent"
                    >
                      <svg viewBox="0 0 24 24" className={`h-3 w-3 transition-transform ${isOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M9 5l7 7-7 7" />
                      </svg>
                      Steps &amp; coaching points
                    </button>
                    )}

                    {isOpen && !selecting && (
                      <div className="mt-3 space-y-3 border-t border-line pt-3">
                        <p className="text-xs leading-relaxed text-foreground-dim">{p.about}</p>
                        <ol className="space-y-1.5">
                          {p.frames.map((f, i) => (
                            <li key={i} className="flex gap-2 text-xs leading-relaxed text-foreground-dim">
                              <span className="shrink-0 font-mono font-bold text-foreground-mute">{i === 0 ? "SET" : i}</span>
                              <span>{f.note}</span>
                            </li>
                          ))}
                        </ol>
                        {p.keys.length > 0 && (
                          <div>
                            <p className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Coaching points</p>
                            <ul className="mt-1 list-disc space-y-1 pl-4">
                              {p.keys.map((k, i) => (
                                <li key={i} className="text-xs leading-relaxed text-foreground-dim">
                                  {k}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {p.source && <p className="text-[11px] leading-relaxed text-foreground-mute">{p.source}</p>}
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-3">
                      {selecting ? (
                        <span className={`text-xs font-extrabold uppercase tracking-wide ${isPicked ? "text-accent" : "text-foreground-mute"}`}>
                          {isPicked ? (tab === "hidden" ? "Will be restored" : "Will be hidden") : "Tap to select"}
                        </span>
                      ) : (
                        <ButtonLink href={`/teams/${teamId}/plays/${p.id}`} size="sm" variant="secondary">
                          View play
                        </ButtonLink>
                      )}
                      <span className="shrink-0 text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                        {p.frames.length} beats
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      {selecting && (
        <div
          className="sticky z-40 -mx-4 space-y-2 rounded-t-2xl border-t border-line bg-background px-5 py-3 shadow-[0_-6px_16px_rgba(0,0,0,0.06)]"
          style={{ bottom: "var(--team-bottom-nav-height, calc(4.75rem + env(safe-area-inset-bottom)))" }}
        >
          {bulkError && <p className="text-xs font-bold text-danger">{bulkError}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-foreground">
              {selected.size === 0 ? "None selected" : `${selected.size} selected`}
            </span>
            <Button
              variant={tab === "hidden" ? "primary" : "danger"}
              size="md"
              disabled={selected.size === 0 || bulkBusy}
              onClick={applyBulk}
            >
              {bulkBusy
                ? "Saving…"
                : tab === "hidden"
                  ? `Restore ${selected.size || ""} ${selected.size === 1 ? "play" : "plays"}`
                  : `Hide ${selected.size || ""} ${selected.size === 1 ? "play" : "plays"}`}
            </Button>
          </div>
        </div>
      )}
    </div>
    {showPane && focusedPlay && (
      <aside aria-label="Play preview" className="sticky top-20 min-w-0 max-h-[calc(100dvh-6rem)] flex-1 overflow-y-auto rounded-2xl border border-line bg-background p-4">
        <PlayViewer
          key={focusedPlay.id}
          play={focusedPlay}
          teamId={teamId}
          canEdit={canReorder}
          embedded
          editHref={customIds.has(focusedPlay.id) ? `/teams/${teamId}/plays/designer?custom=${focusedPlay.id}` : undefined}
        />
      </aside>
    )}
    </div>
  );
}
