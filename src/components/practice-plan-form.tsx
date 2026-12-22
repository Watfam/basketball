"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePracticePlan, deletePracticePlan } from "@/app/actions";
import { TEAM_FOCUS_AREAS } from "@/lib/basketball/taxonomy";
import {
  totalMinutes,
  emptyBlock,
  cleanBlocks,
  parsePastedList,
  matchDrillName,
  generateSkeleton,
  tagGroups,
  groupOptions,
  PRACTICE_SHAPES,
  PRACTICE_CATEGORIES,
  CATEGORY_BY_KEY,
  DEFAULT_TEAM_NAMES,
  effectiveCategory,
  categoryTotals,
  shapeSegments,
  clockStarts,
  endClock,
  shuffleSplit,
  cleanPracticeMeta,
  isEmptyMeta,
  type PracticeBlock,
  type PracticeCategoryKey,
  type PracticeMeta,
  type PracticeSplit,
  type PracticeShapeKey,
} from "@/lib/basketball/practice";
import { haptic } from "@/lib/haptics";
import type { DiagramOption } from "@/lib/plays/diagram-store";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { Card } from "@/components/ui/card";
import { FormError, Input, TextArea } from "@/components/ui/field";

type ExistingPlan = {
  id: string;
  title: string;
  practice_date: string | null;
  focus_areas: string[] | null;
  blocks: PracticeBlock[] | null;
  meta?: PracticeMeta;
};

/** A player on the team roster, as the label that is printed on the plan: "#2 Marcus". */
export type RosterPlayer = { id: string; label: string };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("That took too long — try again.")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

const newId = () => Math.random().toString(36).slice(2, 10);

type DrillOption = { id: string; name: string };

/**
 * The practice builder, rebuilt around how Matt actually writes these —
 * a flat list typed fast, one drill per line, blank lines for grouping,
 * nothing else. The first version asked for a label, a minute count and
 * notes on every row; his real practice notes have none of that, so the
 * form was slower than the notes app it was replacing.
 *
 * Entry is now a single-line-per-row list: type, Enter, type, Enter —
 * the same rhythm as any checklist app. Minutes and notes still exist
 * but stay collapsed until tapped open, and a plan can be built entirely
 * without ever touching them.
 */
export function PracticePlanForm({
  teamId,
  existing,
  availableDrills = [],
  diagrams = [],
  quickNames = [],
  roster = [],
}: {
  teamId: string;
  existing?: ExistingPlan;
  availableDrills?: DrillOption[];
  /** The team's own drills and whiteboard diagrams, for attaching a picture to a row. */
  diagrams?: DiagramOption[];
  // This coach's own most-used drill names, ranked by frequency across
  // past plans — see frequentDrillNames. Empty on the very first plan;
  // grows on its own after that.
  quickNames?: string[];
  roster?: RosterPlayer[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [date, setDate] = useState(existing?.practice_date ?? "");
  const [focusAreas, setFocusAreas] = useState<string[]>(existing?.focus_areas ?? []);
  const [blocks, setBlocks] = useState<PracticeBlock[]>(
    existing?.blocks && existing.blocks.length > 0 ? existing.blocks : [emptyBlock()]
  );
  const [startTime, setStartTime] = useState(existing?.meta?.startTime ?? "");
  const [offenseFocus, setOffenseFocus] = useState(existing?.meta?.offenseFocus ?? "");
  const [defenseFocus, setDefenseFocus] = useState(existing?.meta?.defenseFocus ?? "");
  const [teamNames, setTeamNames] = useState<[string, string]>(existing?.meta?.teamNames ?? DEFAULT_TEAM_NAMES);
  const [splits, setSplits] = useState<PracticeSplit[]>(existing?.meta?.splits ?? []);
  const [busyPdf, setBusyPdf] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [shape, setShape] = useState<PracticeShapeKey>("standard");
  const [skeletonMinutes, setSkeletonMinutes] = useState(90);
  // Open on a brand-new plan (picking a shape is the natural first move)
  // and closed when editing one that already exists (the drills are what
  // you came back for).
  const [setupOpen, setSetupOpen] = useState(!existing);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [deleting, startDeleteTransition] = useTransition();

  const rowRefs = useRef<(HTMLInputElement | null)[]>([]);
  const sectionRefs = useRef<(HTMLInputElement | null)[]>([]);

  function focusRow(index: number) {
    requestAnimationFrame(() => rowRefs.current[index]?.focus());
  }

  function focusSection(index: number) {
    requestAnimationFrame(() => sectionRefs.current[index]?.focus());
  }

  function updateBlock(index: number, patch: Partial<PracticeBlock>) {
    setBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }

  /** Enter moves to (or creates) the next row — the whole point of this rebuild. */
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === "Enter") {
      e.preventDefault();
      haptic("tap");
      if (index === blocks.length - 1) {
        setBlocks((prev) => [...prev, emptyBlock()]);
        focusRow(index + 1);
      } else {
        focusRow(index + 1);
      }
      return;
    }
    // Backspace on an empty row deletes it and drops back to the previous
    // one — the same feel as a notes app or checklist, not a form.
    if (e.key === "Backspace" && blocks[index].label === "" && blocks.length > 1) {
      e.preventDefault();
      haptic("tap");
      setBlocks((prev) => prev.filter((_, i) => i !== index));
      focusRow(Math.max(0, index - 1));
    }
  }

  /** Fills a specific blank row in place and opens a fresh blank row
      right after it — same rhythm as typing it, minus the typing. Tied
      to the row's own index rather than "whichever row is last," so
      tapping a quick name under Warmup's blank row fills Warmup, not
      whatever group happens to be at the bottom of the plan. */
  function fillBlankRow(index: number, name: string) {
    haptic("tap");
    setBlocks((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], label: name };
      next.splice(index + 1, 0, emptyBlock());
      return next;
    });
    focusRow(index + 1);
  }

  function addSection() {
    haptic("tap");
    setBlocks((prev) => [...prev, { label: "", isSection: true }]);
  }

  /** Drops a new group header directly above an existing row — the fix
      for a plan built flat that now needs structure retrofitted onto it,
      without touching any of the rows already there. */
  function insertGroupAbove(index: number) {
    haptic("tap");
    setBlocks((prev) => {
      const next = [...prev];
      next.splice(index, 0, { label: "", isSection: true });
      return next;
    });
    setExpandedRow(null);
    focusSection(index);
  }

  function removeBlock(index: number) {
    haptic("tap");
    setBlocks((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [emptyBlock()]));
    setExpandedRow(null);
  }

  /** Swaps a row with its immediate neighbor. Carries the expanded
      panel along with the moved row — without this, the panel stays
      pinned to the old index, so after one tap it silently shows a
      different row and Up/Down looks like it stopped working. */
  function moveBlock(index: number, dir: -1 | 1) {
    haptic("tap");
    setBlocks((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setExpandedRow((prev) => (prev === index ? index + dir : prev));
  }

  /** Relocates a row directly into another group, as its last row —
      the fix for moving a drill any real distance, where Up/Down one
      step at a time is unusable. */
  function moveBlockToGroup(index: number, targetGroupId: number) {
    haptic("tap");
    setBlocks((prev) => {
      const block = prev[index];
      const withoutBlock = prev.filter((_, i) => i !== index);
      const tagged = tagGroups(withoutBlock);
      let insertAt = withoutBlock.length;
      for (let i = 0; i < tagged.length; i++) {
        const gid = tagged[i].groupId;
        if (gid === targetGroupId) insertAt = i + 1;
        else if (gid > targetGroupId) break;
      }
      const next = [...withoutBlock];
      next.splice(insertAt, 0, block);
      return next;
    });
    setExpandedRow(null);
  }

  /** Replaces the whole list with a named, timed skeleton for the chosen
      shape — a starting structure, never a finished plan. */
  function applySkeleton() {
    haptic("success");
    setBlocks(generateSkeleton(shape, skeletonMinutes));
    setPasteOpen(false);
  }

  function importPaste() {
    const parsed = parsePastedList(pasteText);
    if (parsed.length === 0) return;
    haptic("success");
    setBlocks(parsed);
    setPasteText("");
    setPasteOpen(false);
  }

  function toggleFocus(value: string) {
    haptic("tap");
    setFocusAreas((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );
  }

  const hadMeta = Boolean(existing?.meta && !isEmptyMeta(existing.meta));

  function buildMeta(): PracticeMeta {
    const names: [string, string] = [teamNames[0].trim() || DEFAULT_TEAM_NAMES[0], teamNames[1].trim() || DEFAULT_TEAM_NAMES[1]];
    return cleanPracticeMeta({
      startTime: startTime || undefined,
      offenseFocus,
      defenseFocus,
      teamNames: splits.length > 0 ? names : undefined,
      splits,
    });
  }

  /** Saves the plan as it is on screen. Resolves to the plan id, or the reason it couldn't. */
  async function persist(): Promise<{ planId: string } | { error: string }> {
    if (!title.trim()) return { error: "Give the plan a title." };
    const meta = buildMeta();
    const result = await savePracticePlan(teamId, existing?.id ?? null, {
      title,
      practiceDate: date || null,
      focusAreas,
      blocks: cleanBlocks(blocks),
      // Plans that never used the new fields save exactly as before, so they still save before the database update is run.
      ...(isEmptyMeta(meta) && !hadMeta ? {} : { meta }),
    });
    if (result?.error || !result?.planId) return { error: result?.error ?? "Couldn't save the plan." };
    return { planId: result.planId };
  }

  function save() {
    haptic("tap");
    setError(null);
    startTransition(async () => {
      const result = await persist();
      if ("error" in result) {
        setError(result.error);
        return;
      }
      haptic("success");
      router.push(`/teams/${teamId}/practice`);
    });
  }

  async function fetchPdf(planId: string) {
    const res = await withTimeout(fetch(`/api/practice-pdf?teamId=${encodeURIComponent(teamId)}&planId=${encodeURIComponent(planId)}`), 30_000);
    if (!res.ok) throw new Error("Couldn't build the PDF — try again.");
    return res.blob();
  }

  async function savedPlanId(): Promise<string> {
    const result = await persist();
    if ("error" in result) throw new Error(result.error);
    return result.planId;
  }

  function afterPdf(planId: string) {
    if (!existing) router.replace(`/teams/${teamId}/practice/${planId}`);
    else router.refresh();
  }

  async function viewPdf() {
    haptic("tap");
    setError(null);
    setBusyPdf(true);
    // Opened before any await — a tab opened after one is blocked as a popup on iOS.
    const tab = window.open("", "_blank");
    try {
      const planId = await savedPlanId();
      const url = URL.createObjectURL(await fetchPdf(planId));
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setBusyPdf(false);
      afterPdf(planId);
    } catch (e) {
      tab?.close();
      setBusyPdf(false);
      setError(e instanceof Error ? e.message : "Something went wrong preparing the PDF.");
    }
  }

  /** The native share sheet takes the PDF straight to AirDrop, Messages or Print. */
  async function sharePdf() {
    haptic("tap");
    setError(null);
    setBusyPdf(true);
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    try {
      const planId = await savedPlanId();
      const blob = await fetchPdf(planId);
      const slug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "practice";
      const file = new File([blob], `practice-${slug}.pdf`, { type: "application/pdf" });
      if (nav.share && nav.canShare?.({ files: [file] })) await nav.share({ files: [file] });
      else window.open(URL.createObjectURL(blob), "_blank");
      setBusyPdf(false);
      afterPdf(planId);
    } catch (e) {
      setBusyPdf(false);
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Something went wrong preparing the PDF.");
    }
  }

  // Teams: every roster player, plus anyone named in a saved split who has since left the roster.
  const playerLabels = [...new Set([...roster.map((r) => r.label), ...splits.flatMap((sp) => [...sp.teamA, ...sp.teamB])])];

  function updateSplit(id: string, fn: (sp: PracticeSplit) => PracticeSplit) {
    setSplits((prev) => prev.map((sp) => (sp.id === id ? fn(sp) : sp)));
  }

  /** Tap cycles a player: not playing -> team 1 -> team 2 -> not playing. */
  function cyclePlayer(id: string, label: string) {
    haptic("tap");
    updateSplit(id, (sp) => {
      const a = sp.teamA.includes(label);
      const b = sp.teamB.includes(label);
      const without = (list: string[]) => list.filter((n) => n !== label);
      if (!a && !b) return { ...sp, teamA: [...sp.teamA, label] };
      if (a) return { ...sp, teamA: without(sp.teamA), teamB: [...sp.teamB, label] };
      return { ...sp, teamB: without(sp.teamB) };
    });
  }

  /** Re-deals the players already on a team (so tapping absent players off first works), or everyone when nobody is placed yet. */
  function shuffle(id: string) {
    haptic("success");
    updateSplit(id, (sp) => {
      const placed = [...sp.teamA, ...sp.teamB];
      return { ...sp, ...shuffleSplit(placed.length > 0 ? placed : playerLabels) };
    });
  }

  function addSplit() {
    haptic("tap");
    setSplits((prev) => [...prev, { id: newId(), ...shuffleSplit(playerLabels) }]);
  }

  function remove() {
    if (!existing) return;
    haptic("tap");
    startDeleteTransition(async () => {
      const result = await deletePracticePlan(existing.id, teamId);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.push(`/teams/${teamId}/practice`);
    });
  }

  const minutes = totalMinutes(cleanBlocks(blocks));
  const clocks = clockStarts(blocks, startTime);
  const ends = endClock(blocks, startTime);
  const segments = shapeSegments(blocks);
  const totals = categoryTotals(blocks);

  // What the collapsed Setup row says, so it's worth collapsing: the
  // state you'd otherwise have to open it to check.
  const setupSummary =
    focusAreas.length > 0
      ? `${focusAreas.length} focus ${focusAreas.length === 1 ? "area" : "areas"} · ${PRACTICE_SHAPES[shape].label} · ${skeletonMinutes} min`
      : "Set focus areas, or generate a skeleton";

  return (
    <div className="mx-auto w-full max-w-md md:max-w-xl wide:max-w-none">
      <div className="flex flex-col gap-5 wide:grid wide:grid-cols-[minmax(0,1fr)_22rem] wide:items-start wide:gap-6">
        <div className="contents wide:block wide:space-y-5">
      <section className="panel-lit order-1 rounded-3xl border border-line bg-surface p-6">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">
          Practice Plan
        </p>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tuesday — Run and Jump install"
          className="font-display mt-2 w-full border-b border-line bg-transparent pb-2 text-2xl uppercase text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
        />
        <div className="mt-4 flex flex-wrap items-end gap-3">
          {/* Wrapped so each field keeps its own width (Input is w-full). */}
          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Date</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">Starts</span>
            <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </label>
          {minutes > 0 && (
            <span className="ml-auto pb-3 text-right text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
              {minutes} min{ends ? ` · ends ${ends}` : ""}
            </span>
          )}
        </div>
      </section>

      <section className="order-4 min-w-0">
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="font-display text-xl uppercase leading-none tracking-wide text-foreground">
            Drills
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              haptic("tap");
              setPasteOpen((v) => !v);
            }}
          >
            {pasteOpen ? "Cancel paste" : "Paste a list"}
          </Button>
        </div>

        {pasteOpen && (
          <div className="mb-3 rounded-2xl border border-accent/40 bg-accent/5 p-3.5">
            <p className="mb-2 text-xs leading-relaxed text-foreground-dim">
              Paste it exactly how you&rsquo;d write it in Notes — one drill per line, a blank
              line between groups. This replaces the list below.
            </p>
            <TextArea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder={"Celtic drill\nOlympic shooting\n\nShell Drill\n4UP"}
              autoFocus
            />
            <Button size="sm" block onClick={importPaste} disabled={!pasteText.trim()} className="mt-2">
              Use this list
            </Button>
          </div>
        )}

        <Card className="p-2">
          {(() => {
            // A running count of drill rows only — numbering straight
            // through the array would count dividers too, and skipping
            // 5 and 9 in a numbered list reads as "where did those go,"
            // not as "that's a section break."
            //
            // Computed as a plain pass up front, rather than mutated
            // inline while building the JSX below, so each row's numbers
            // are fixed before render instead of depending on render order.
            //
            // A header names and totals the group that FOLLOWS it (like any
            // heading), not the rows above — so group totals are attributed
            // by group id, tagged in one pass and summed in a second.
            type RowMeta = { rowNumber: number | null; rollingMinutes: number; groupTotal: number };
            const tagged = tagGroups(blocks);
            const groups = groupOptions(blocks);
            const groupTotals = tagged.reduce(
              (totals, { block, groupId }) =>
                block.isSection ? totals : { ...totals, [groupId]: (totals[groupId] ?? 0) + (block.minutes || 0) },
              {} as Record<number, number>
            );
            const { entries: rowMeta } = tagged.reduce(
              (acc, { block, groupId }) => {
                if (block.isSection) {
                  const entry: RowMeta = { rowNumber: null, rollingMinutes: 0, groupTotal: groupTotals[groupId] ?? 0 };
                  return { ...acc, entries: [...acc.entries, entry] };
                }
                const drillNumber = acc.drillNumber + 1;
                const rollingMinutes = acc.rollingMinutes + (block.minutes || 0);
                const entry: RowMeta = { rowNumber: drillNumber, rollingMinutes, groupTotal: 0 };
                return { drillNumber, rollingMinutes, entries: [...acc.entries, entry] };
              },
              { drillNumber: 0, rollingMinutes: 0, entries: [] as RowMeta[] }
            );

            return blocks.map((block, i) => {
            const { rowNumber, rollingMinutes, groupTotal } = rowMeta[i];
            if (block.isSection) {
              return (
                <div
                  key={i}
                  className={`flex flex-wrap items-center gap-1 rounded-lg bg-raised px-2.5 py-2 ${i > 0 ? "mt-2" : ""}`}
                  style={block.category ? { boxShadow: `inset 4px 0 0 ${CATEGORY_BY_KEY[block.category].color}` } : undefined}
                >
                  <input
                    ref={(el) => {
                      sectionRefs.current[i] = el;
                    }}
                    value={block.label}
                    onChange={(e) => updateBlock(i, { label: e.target.value })}
                    placeholder="Group name (optional)"
                    className="min-w-0 flex-1 bg-transparent text-base font-extrabold uppercase tracking-wide text-foreground-dim placeholder:text-foreground-mute placeholder:font-bold focus:text-foreground focus:outline-none"
                  />
                  {groupTotal > 0 && (
                    <span className="shrink-0 text-[11px] font-extrabold text-foreground-mute">
                      {groupTotal} min
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => moveBlock(i, -1)}
                    disabled={i === 0}
                    aria-label="Move group up"
                    className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-bold leading-none text-foreground-mute transition-colors hover:text-foreground disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBlock(i, 1)}
                    disabled={i === blocks.length - 1}
                    aria-label="Move group down"
                    className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-bold leading-none text-foreground-mute transition-colors hover:text-foreground disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(i)}
                    aria-label="Remove group"
                    className="shrink-0 rounded-md px-1.5 py-1 text-[13px] font-bold leading-none text-foreground-mute transition-colors hover:text-danger"
                  >
                    ✕
                  </button>
                  <label className="flex basis-full items-center gap-2 pt-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Counts as</span>
                    <select
                      value={block.category ?? ""}
                      onChange={(e) => updateBlock(i, { category: (e.target.value || undefined) as PracticeCategoryKey | undefined })}
                      className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-base text-foreground focus:border-accent focus:outline-none"
                    >
                      <option value="">No category</option>
                      {PRACTICE_CATEGORIES.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            }

            const suggestion =
              !block.drillId && block.label.length >= 3
                ? matchDrillName(block.label, availableDrills)
                : null;
            const expanded = expandedRow === i;
            const category = effectiveCategory(blocks, i);
            const currentGroupId = tagged[i].groupId;

            return (
              <div key={i} className={i > 0 ? "border-t border-line" : ""}>
                <div className="flex items-center gap-1.5 px-2 py-2">
                  <span
                    className="h-6 w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: category ? CATEGORY_BY_KEY[category].color : "transparent" }}
                    aria-hidden
                  />
                  <span className="w-5 shrink-0 text-center text-[11px] font-bold text-foreground-mute">
                    {rowNumber}
                  </span>
                  <input
                    ref={(el) => {
                      rowRefs.current[i] = el;
                    }}
                    value={block.label}
                    onChange={(e) => updateBlock(i, { label: e.target.value })}
                    onKeyDown={(e) => handleKeyDown(e, i)}
                    placeholder="Drill or activity name"
                    className="min-w-0 flex-1 bg-transparent py-1 text-base font-semibold text-foreground placeholder:text-foreground-mute placeholder:font-normal focus:outline-none"
                  />
                  {block.minutes ? (
                    <span className="shrink-0 text-[11px] font-extrabold text-foreground-mute">
                      {block.minutes}m
                    </span>
                  ) : null}
                  {clocks[i] ? (
                    <span className="shrink-0 text-[11px] font-bold text-foreground-mute/70">{clocks[i]}</span>
                  ) : (
                    minutes > 0 && (
                      <span className="shrink-0 text-[11px] font-bold text-foreground-mute/70">@{rollingMinutes}m</span>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      haptic("tap");
                      setExpandedRow(expanded ? null : i);
                    }}
                    className="shrink-0 rounded-md px-1.5 py-1 text-[13px] font-bold leading-none text-foreground-mute transition-colors hover:text-foreground"
                    aria-label="More options"
                  >
                    ···
                  </button>
                </div>

                {block.label === "" && quickNames.length > 0 && !pasteOpen && (
                  <div className="ml-8 mb-1.5 flex flex-wrap gap-1.5">
                    {quickNames.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => fillBlankRow(i, name)}
                        className="rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-bold text-foreground-dim transition-colors hover:border-accent hover:text-accent"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}

                {suggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic("tap");
                      updateBlock(i, { drillId: suggestion.id });
                    }}
                    className="ml-8 mb-1.5 block text-[11px] font-extrabold uppercase tracking-wide text-[var(--data-cyan)] transition-colors hover:opacity-80"
                  >
                    ↳ Link to &ldquo;{suggestion.name}&rdquo; in the drill library
                  </button>
                )}
                {block.drillId && (
                  <p className="ml-8 mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--data-cyan)]">
                    Linked to drill library
                  </p>
                )}
                {block.diagramId && (
                  <p className="ml-8 mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--data-cyan)]">
                    Diagram: {diagrams.find((d) => d.id === block.diagramId)?.name ?? "removed"}
                  </p>
                )}
                {block.goal?.target ? (
                  <p className="ml-8 mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--data-positive)]">
                    Goal: {block.goal.target}
                    {block.goal.unit ? ` ${block.goal.unit}` : ""}
                  </p>
                ) : null}

                {expanded && (
                  <div className="mb-2 ml-8 mr-2 space-y-2 rounded-lg border border-line bg-raised p-2.5">
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                        Minutes
                      </label>
                      <input
                        type="number"
                        value={block.minutes || ""}
                        onChange={(e) => updateBlock(i, { minutes: Number(e.target.value) || undefined })}
                        placeholder="—"
                        className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-center text-base text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                        Counts as
                      </label>
                      <select
                        value={block.category ?? ""}
                        onChange={(e) => updateBlock(i, { category: (e.target.value || undefined) as PracticeCategoryKey | undefined })}
                        className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-base text-foreground focus:border-accent focus:outline-none"
                      >
                        <option value="">
                          Same as group{category && !block.category ? ` (${CATEGORY_BY_KEY[category].label})` : ""}
                        </option>
                        {PRACTICE_CATEGORIES.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {(diagrams.length > 0 || block.diagramId) && (
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Diagram</label>
                        <select
                          value={block.diagramId ?? ""}
                          onChange={(e) => {
                            const picked = diagrams.find((d) => d.id === e.target.value);
                            updateBlock(i, {
                              diagramId: picked?.id,
                              ...(picked && !block.label.trim() ? { label: picked.name } : {}),
                              ...(picked && !block.minutes && picked.minutes ? { minutes: picked.minutes } : {}),
                            });
                          }}
                          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-base text-foreground focus:border-accent focus:outline-none"
                        >
                          <option value="">None</option>
                          {diagrams.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                              {d.minutes ? ` (${d.minutes} min)` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                        Goal
                      </label>
                      <input
                        type="number"
                        value={block.goal?.target || ""}
                        onChange={(e) =>
                          updateBlock(i, {
                            goal: { target: Number(e.target.value) || 0, unit: block.goal?.unit },
                          })
                        }
                        placeholder="—"
                        className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-center text-base text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
                      />
                      <input
                        type="text"
                        value={block.goal?.unit ?? ""}
                        onChange={(e) =>
                          updateBlock(i, {
                            goal: { target: block.goal?.target ?? 0, unit: e.target.value },
                          })
                        }
                        placeholder="unit — pts, makes, reps"
                        className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-base text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
                      />
                    </div>
                    {groups.length > 1 && (
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                          Move to
                        </label>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value === "") return;
                            moveBlockToGroup(i, Number(e.target.value));
                          }}
                          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-base text-foreground focus:border-accent focus:outline-none"
                        >
                          <option value="">Choose a group…</option>
                          {groups
                            .filter((g) => g.groupId !== currentGroupId)
                            .map((g) => (
                              <option key={g.groupId} value={g.groupId}>
                                {g.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    <textarea
                      value={block.notes ?? ""}
                      onChange={(e) => updateBlock(i, { notes: e.target.value })}
                      rows={2}
                      placeholder="Notes (optional)"
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
                    />
                    {/* -mx-3 lines the button text up with the fields above;
                        wraps on narrow phones now that each has a tap area. */}
                    <div className="-mx-3 flex flex-wrap justify-between">
                      <div className="flex">
                        <Button variant="ghost" size="sm" onClick={() => moveBlock(i, -1)} disabled={i === 0}>
                          ↑ Up
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => moveBlock(i, 1)}
                          disabled={i === blocks.length - 1}
                        >
                          ↓ Down
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => insertGroupAbove(i)}>
                          + Group above
                        </Button>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => removeBlock(i)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
            });
          })()}
        </Card>

        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              setBlocks((prev) => [...prev, emptyBlock()]);
              focusRow(blocks.length);
            }}
            className="flex-1 rounded-xl border border-dashed border-line py-2.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-dim transition-colors hover:border-accent hover:text-accent"
          >
            + Add drill
          </button>
          <button
            type="button"
            onClick={addSection}
            className="rounded-xl border border-dashed border-line px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-dim transition-colors hover:border-accent hover:text-accent"
          >
            + Group
          </button>
        </div>
      </section>

        </div>
        <div className="contents wide:sticky wide:top-20 wide:block wide:max-h-[calc(100dvh-6rem)] wide:space-y-5 wide:overflow-y-auto wide:pb-1">
      <section className="panel-lit order-2 rounded-3xl border border-line bg-surface p-5">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Shape of practice</p>
        {segments.length === 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-foreground-mute">
            Give drills minutes and a category and the practice shows up here as a bar — so you can see at a glance how much of it is defense, skill work or scrimmage.
          </p>
        ) : (
          <>
            <div className="mt-3 flex h-4 overflow-hidden rounded-md bg-raised" role="img" aria-label="How the practice time is split">
              {segments.map((seg, i) => (
                <div
                  key={i}
                  style={{ flexGrow: seg.minutes, flexBasis: 0, backgroundColor: seg.category ? CATEGORY_BY_KEY[seg.category].color : "var(--line)" }}
                />
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5">
              {totals.map((t) => (
                <li key={t.category ?? "none"} className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground-dim">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: t.category ? CATEGORY_BY_KEY[t.category].color : "var(--line)" }} />
                  {t.category ? CATEGORY_BY_KEY[t.category].label : "No category"} {t.minutes}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Focus areas and Quick Start collapse into one line. Both are
          things you set once at the start; leaving them expanded pushed
          the drill list — the actual plan — most of a screen down. */}
      <section className="panel-lit order-3 overflow-hidden rounded-3xl border border-line bg-surface">
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setSetupOpen((v) => !v);
          }}
          aria-expanded={setupOpen}
          aria-controls="practice-setup"
          className="flex w-full items-center gap-3 px-6 py-4 text-left"
        >
          <span className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">
            Setup
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-foreground-dim">
            {setupSummary}
          </span>
          <span
            className={`shrink-0 text-[13px] leading-none text-foreground-mute transition-transform ${
              setupOpen ? "rotate-180" : ""
            }`}
            aria-hidden
          >
            ⌄
          </span>
        </button>

        <div id="practice-setup" hidden={!setupOpen} className="px-6 pb-6">
        <div className="grid gap-3 sm:grid-cols-2 wide:grid-cols-1">
          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.2em] text-foreground-mute">Offense focus</span>
            <Input value={offenseFocus} onChange={(e) => setOffenseFocus(e.target.value)} placeholder="e.g. Attack closeouts" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.2em] text-foreground-mute">Defense focus</span>
            <Input value={defenseFocus} onChange={(e) => setDefenseFocus(e.target.value)} placeholder="e.g. Early help, loud talk" />
          </label>
        </div>

        <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-foreground-mute">
          Team focus
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {TEAM_FOCUS_AREAS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => toggleFocus(f.value)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                focusAreas.includes(f.value)
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-line text-foreground-dim"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-foreground-mute">
          Quick Start
        </p>
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {(Object.entries(PRACTICE_SHAPES) as [PracticeShapeKey, (typeof PRACTICE_SHAPES)[PracticeShapeKey]][]).map(
            ([key, s]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  haptic("tap");
                  setShape(key);
                }}
                className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                  shape === key
                    ? "border-accent bg-accent/10"
                    : "border-line bg-raised"
                }`}
              >
                <span
                  className={`block text-xs font-extrabold ${shape === key ? "text-accent" : "text-foreground"}`}
                >
                  {s.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-foreground-mute">
                  {s.description}
                </span>
              </button>
            )
          )}
        </div>
        <div className="mt-3 flex items-center gap-1.5">
          {[60, 75, 90, 120].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                haptic("tap");
                setSkeletonMinutes(m);
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                skeletonMinutes === m
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-raised text-foreground-dim"
              }`}
            >
              {m}
            </button>
          ))}
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
            min
          </span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Button onClick={applySkeleton} className="shrink-0">
            Generate skeleton
          </Button>
          <p className="text-[11px] leading-snug text-foreground-mute">
            Names and times only, sized to fit — replaces the drills below. Blank
            rows stay blank until you fill them.
          </p>
        </div>
        </div>
      </section>

      <section className="panel-lit order-5 rounded-3xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Teams</p>
          <Button variant="secondary" size="sm" onClick={addSplit}>
            {splits.length === 0 ? "Split the team" : "+ Another split"}
          </Button>
        </div>
        {splits.length === 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-foreground-mute">
            Split the roster into two scrimmage teams. It prints on the plan so everyone knows who is on which side.
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[0, 1].map((n) => (
                <Input
                  key={n}
                  aria-label={`Team ${n + 1} name`}
                  value={teamNames[n]}
                  onChange={(e) => setTeamNames((prev) => (n === 0 ? [e.target.value, prev[1]] : [prev[0], e.target.value]))}
                  placeholder={DEFAULT_TEAM_NAMES[n]}
                />
              ))}
            </div>
            {splits.map((sp, si) => (
              <div key={sp.id} className="mt-4 border-t border-line pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">
                    {splits.length > 1 ? `Split ${si + 1}` : "Tap a player to change team"} · {sp.teamA.length} v {sp.teamB.length}
                  </span>
                  <span className="flex">
                    <Button variant="ghost" size="sm" onClick={() => shuffle(sp.id)}>
                      Shuffle
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        haptic("tap");
                        setSplits((prev) => prev.filter((x) => x.id !== sp.id));
                      }}
                    >
                      Remove
                    </Button>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {playerLabels.map((label) => {
                    const onA = sp.teamA.includes(label);
                    const onB = sp.teamB.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => cyclePlayer(sp.id, label)}
                        className={`min-h-9 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                          onA
                            ? "bg-foreground text-background"
                            : onB
                              ? "border-2 border-foreground bg-surface text-foreground"
                              : "border border-line text-foreground-mute line-through decoration-foreground-mute/50"
                        }`}
                        aria-label={`${label}: ${onA ? teamNames[0] : onB ? teamNames[1] : "not playing"}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] leading-snug text-foreground-mute">
                  Filled = {teamNames[0] || DEFAULT_TEAM_NAMES[0]}, outlined = {teamNames[1] || DEFAULT_TEAM_NAMES[1]}, struck through = sitting out. Shuffle re-deals only the players on a team.
                </p>
              </div>
            ))}
          </>
        )}
        {playerLabels.length === 0 && splits.length === 0 && (
          <p className="mt-2 text-[11px] text-foreground-mute">Add players to the team roster first.</p>
        )}
      </section>

      <div className="order-6 space-y-4">
        {error && <FormError className="text-center">{error}</FormError>}

        <Button size="lg" block onClick={save} disabled={pending || busyPdf}>
          {pending ? "Saving…" : existing ? "Save changes" : "Save plan"}
        </Button>

        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="secondary" size="md" onClick={viewPdf} disabled={pending || busyPdf}>
            {busyPdf ? "Preparing…" : "View PDF"}
          </Button>
          <Button variant="secondary" size="md" onClick={sharePdf} disabled={pending || busyPdf}>
            {busyPdf ? "Preparing…" : "Share PDF"}
          </Button>
        </div>

        {existing && (
          <ConfirmDelete label="Delete this plan" question="Delete this practice plan? This can't be undone." busy={deleting} onConfirm={remove} />
        )}
      </div>
        </div>
      </div>
    </div>
  );
}
