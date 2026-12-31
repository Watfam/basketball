"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { resetPlayEditAction, savePlayEditAction, saveMasterOverrideAction } from "@/app/actions/play-edits";
import { saveScoutDiagram, deleteScoutDiagram } from "@/app/actions/team";
import { deleteDiagramAction, saveDiagramAction } from "@/app/actions/diagrams";
import { deleteCustomPlayAction, saveCustomPlayAction } from "@/app/actions/custom-plays";
import { deleteLibraryPlayAction } from "@/app/actions/library-deletes";
import type { ScoutSectionKey } from "@/lib/scouting/report";
import { FilmPlayer } from "@/components/plays/film-player";
import { ChecksSheet } from "@/components/plays/checks-sheet";
import { SaySheet } from "@/components/plays/say-sheet";
import { FrameStrip } from "@/components/plays/frame-strip";
import { BeatLanes } from "@/components/plays/beat-lanes";
import { PlayTimeline } from "@/components/plays/play-timeline";
import { LineInspector, PickBar } from "@/components/plays/line-inspector";
import { applyBoardEdit, equipmentSummary } from "@/lib/plays/board";
import { blankDrillFrames, parseTags, type CourtSize, type DiagramKind } from "@/lib/plays/diagram-store";
import { PLAY_CATEGORY_LABEL, type PlayCategory } from "@/lib/plays/category";
import { PlayCourt, type Tool } from "@/components/plays/play-court";
import { PlayerSheet } from "@/components/plays/player-sheet";
import { PlayerLabelsProvider, usePlayerLabels } from "@/components/plays/player-labels";
import { LabelSheet, type LabelDraft } from "@/components/plays/label-sheet";
import { Toolbar } from "@/components/plays/toolbar";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { FormError, Input, TextArea } from "@/components/ui/field";
import { computeContentBounds, HALF_COURT_REGION } from "@/lib/plays/bounds";
import { checkPlay, type PlayFix } from "@/lib/plays/checks";
import type { Coverage } from "@/lib/plays/coverage";
import type { Point } from "@/lib/plays/geometry";
import { duplicateFrameAt, moveFrame, movePlayerAcrossFrames, movePlayerAndFollow, movePlayerWithDefender, nextFrame, removeFrameAt } from "@/lib/plays/frames";
import { captionFrame } from "@/lib/plays/caption";
import { formationFrame, type Formation } from "@/lib/plays/formations";
import { addLabel, removeLabel, updateLabel } from "@/lib/plays/marks";
import { setLineSlot } from "@/lib/plays/lanes";
import type { SayResult } from "@/lib/plays/say";
import { addTimedLine, effectiveStep, hasExplicitTiming, inTappedOrder, isTimed, removeTimedLine, runTogether, setLineLag, setLineStep, stepsOf, type Lag, type NewLineMode } from "@/lib/plays/sequence";
import { mirrorFrames } from "@/lib/plays/mirror";
import { resolveDefense } from "@/lib/plays/resolve";
import { addDefense, addOffense, matchDefense, removeDefense, removeOffense } from "@/lib/plays/roster";
import { DEFENSE_IDS, OFFENSE_IDS, type DefenseId, type DrawnLine, type Frame, type FrameLabel, type LineColor, type LineType, type OffenseId } from "@/lib/plays/types";
import { haptic } from "@/lib/haptics";

/** Effectively unlimited: a snapshot is just a pointer to the same frame objects with one thing changed, so keeping a long session costs little. */
const HISTORY_LIMIT = 1000;

let lineSeq = 0;
function nextLineId() {
  lineSeq += 1;
  return `line-${lineSeq}`;
}

let labelSeq = 0;
function nextLabelId() {
  labelSeq += 1;
  return `label-${Date.now().toString(36)}-${labelSeq}`;
}

export function PlayDesigner(props: ComponentProps<typeof PlayDesignerInner>) {
  return (
    <PlayerLabelsProvider teamId={props.teamId}>
      <PlayDesignerInner {...props} />
    </PlayerLabelsProvider>
  );
}

function PlayDesignerInner({
  teamId,
  libraryPlayId,
  initialFrames,
  initialPlayName,
  initialVs,
  initialAbout,
  initialKeys,
  scouting,
  diagram,
  customPlay,
}: {
  teamId: string;
  /** Present only when this is a known library play (opened via ?lib=) — unlocks Details and Save, since there is somewhere to save an edit to. A blank new play has nothing to attach an edit to. */
  libraryPlayId?: string;
  initialFrames?: Frame[];
  initialPlayName?: string;
  initialVs?: string;
  initialAbout?: string;
  initialKeys?: string[];
  /** Drawing an opponent's diagram for a scouting report instead of editing a library play: Save writes it into that note, and the back link returns to the note. */
  scouting?: { noteId: string; diagramId: string; section: ScoutSectionKey; backHref: string; backLabel: string };
  /** A team's own drill or whiteboard diagram (hoops.team_diagrams). id is null until the first save creates the row. */
  diagram?: { id: string | null; kind: DiagramKind; tags: string[]; minutes: number | null; court: CourtSize };
  /** A team's own play (hoops.team_plays), built from scratch rather than based on any library play. id is null until the first save creates the row. */
  customPlay?: { id: string | null; category: PlayCategory };
}) {
  const [frames, setFrames] = useState(initialFrames ?? blankDrillFrames());
  const [past, setPast] = useState<Frame[][]>([]);
  const [future, setFuture] = useState<Frame[][]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [mode, setMode] = useState<"edit" | "film">("edit");
  const [tool, setTool] = useState<Tool>("move");
  const [inkColor, setInkColor] = useState<LineColor>("black");
  const [selected, setSelected] = useState<OffenseId | DefenseId | null>(null);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [multi, setMulti] = useState(false);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [lanesOpen, setLanesOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [snap, setSnap] = useState(false);
  const [locked, setLocked] = useState(false);
  const [ghostOn, setGhostOn] = useState(true);
  const [showDefense, setShowDefense] = useState(true);
  const [defenderFollows, setDefenderFollows] = useState(true);
  const [newLineMode, setNewLineMode] = useState<NewLineMode>("auto");
  // A label being placed (pos only) or edited (id). Nothing lands on the court until the sheet saves.
  const [labelSheet, setLabelSheet] = useState<{ kind: FrameLabel["kind"]; pos?: Point; id?: string } | null>(null);
  const [dragging, setDragging] = useState<{ kind: "offense" | "defense"; id: string } | null>(null);
  const [name, setName] = useState(initialPlayName ?? "New Play");
  const [vs, setVs] = useState(initialVs ?? "");
  const [about, setAbout] = useState(initialAbout ?? "");
  const [keysText, setKeysText] = useState((initialKeys ?? []).join("\n"));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsOpener, setDetailsOpener] = useState<HTMLElement | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [masterConfirmArmed, setMasterConfirmArmed] = useState(false);
  const [masterSaveState, setMasterSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [masterSaveError, setMasterSaveError] = useState<string | null>(null);
  const [resetConfirmArmed, setResetConfirmArmed] = useState(false);
  const [resetState, setResetState] = useState<"idle" | "resetting">("idle");
  const [resetError, setResetError] = useState<string | null>(null);
  // Off by default — the court at its real size and spacing first, since an auto-zoomed crop the
  // coach never asked for reads as the view randomly changing on them. "Fit to play" is there to
  // opt into when a play uses only a fraction of the floor and the action would otherwise sit tiny
  // in a corner of the screen.
  const [fitToPlay, setFitToPlay] = useState(false);
  const [diagramId, setDiagramId] = useState(diagram?.id ?? null);
  const [kind, setKind] = useState<DiagramKind>(diagram?.kind ?? "drill");
  const [tagsText, setTagsText] = useState((diagram?.tags ?? []).join(", "));
  const [minutesText, setMinutesText] = useState(diagram?.minutes ? String(diagram.minutes) : "");
  const [court, setCourt] = useState<CourtSize>(diagram?.court ?? "full");
  const [diagramDeleteArmed, setDiagramDeleteArmed] = useState(false);
  const [diagramDeleting, setDiagramDeleting] = useState(false);
  const [customPlayId, setCustomPlayId] = useState(customPlay?.id ?? null);
  const [category, setCategory] = useState<PlayCategory>(customPlay?.category ?? "man");
  const region = fitToPlay ? computeContentBounds(frames) : court === "half" ? HALF_COURT_REGION : undefined;

  const canSave = Boolean(libraryPlayId || scouting || diagram || customPlay);
  const router = useRouter();
  /** Leaving the designer this way (a save, a delete) can fire mid-render, before this component's own
   * body.style.overflow="hidden" (below) or an open Sheet's matching one unwinds through its own cleanup —
   * Next's client navigation does not guarantee that happens before the next page is interactive, so the
   * page you land on can inherit a frozen, unscrollable body. Clearing it here, right before navigating,
   * is a direct guarantee that costs nothing when it was already going to be cleared anyway. */
  const navigate = (href: string) => {
    document.body.style.overflow = "";
    router.push(href);
  };
  const snapshot = JSON.stringify({ frames, name, about, category, kind, tagsText, minutesText, court, keysText: diagram ? keysText : "" });
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const dirty = snapshot !== savedSnapshot;
  const { openSheet: openLabels, mode: labelMode, say } = usePlayerLabels();
  const [sayOpen, setSayOpen] = useState(false);
  const [sayOpener, setSayOpener] = useState<HTMLElement | null>(null);
  const [checksOpen, setChecksOpen] = useState(false);
  const [checksOpener, setChecksOpener] = useState<HTMLElement | null>(null);
  const issues = useMemo(() => checkPlay(frames), [frames]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveOpener, setLeaveOpener] = useState<HTMLElement | null>(null);
  const [scoutDeleteArmed, setScoutDeleteArmed] = useState(false);
  const [scoutDeleting, setScoutDeleting] = useState(false);
  // A just-drawn pass/handoff whose end missed everyone — catch it here, at the moment it's drawn, instead
  // of leaving a coach to discover it later via Checks.
  const [mismatch, setMismatch] = useState<{ lineId: string; point: Point; playerId: OffenseId | DefenseId } | null>(null);

  const frame = frames[activeIndex];
  const selectedLine = selectedLineId ? frame.lines.find((l) => l.id === selectedLineId) : undefined;
  const noteSuggestion = frame ? say(captionFrame(frame, frames[activeIndex - 1], frames[activeIndex + 1])) : "";
  // Step badges appear once a frame has more than one step, or the coach has set timing by hand.
  const stepBadges = (() => {
    if (stepsOf(frame.lines).length < 2 && !hasExplicitTiming(frame.lines)) return undefined;
    const out: Record<string, number> = {};
    for (const l of frame.lines) if (isTimed(l)) out[l.id] = effectiveStep(frame.lines, l);
    return out;
  })();

  // The whole point of design mode: every touch on the court means move or
  // draw, never scroll the page underneath it. Cleared outright on cleanup, not restored from a
  // snapshot — see the matching comment on `navigate`, which also clears this directly as a guarantee
  // in case this effect's own cleanup is still pending when the next page becomes interactive.
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    if (!scouting || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [scouting, dirty]);

  /** Moves to a different frame, dropping any selected line — it belongs to the frame it was selected on, and leaving that frame should drop it rather than leave a stale selection (and its editing handles) pointing wherever it is now. */
  function goToFrame(i: number) {
    setActiveIndex(i);
    setSelectedLineId(null);
    setPickedIds([]);
    setMismatch(null);
  }

  /** Snapshots `frames` for Undo before a mutation — call once per user gesture, never inside a loop of continuous updates (a drag records one snapshot at pickup, not one per pointermove tick). */
  function recordHistory() {
    setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), frames]);
    setFuture([]);
  }

  function undo() {
    if (!past.length) return;
    haptic("tap");
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [frames, ...f].slice(0, HISTORY_LIMIT));
    setFrames(prev);
    setActiveIndex((i) => Math.min(i, prev.length - 1));
    setSelectedLineId(null);
    setMismatch(null);
  }

  function redo() {
    if (!future.length) return;
    haptic("tap");
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, frames].slice(-HISTORY_LIMIT));
    setFrames(next);
    setActiveIndex((i) => Math.min(i, next.length - 1));
    setSelectedLineId(null);
    setMismatch(null);
  }

  function handleDragStateChange(d: { kind: "offense" | "defense"; id: string } | null) {
    if (d && !dragging) recordHistory();
    setDragging(d);
  }

  function updateActive(fn: (f: typeof frame) => typeof frame) {
    setFrames((fs) => fs.map((f, i) => (i === activeIndex ? fn(f) : f)));
  }

  function editBoard(fn: (f: typeof frame) => typeof frame) {
    recordHistory();
    setFrames((fs) => applyBoardEdit(fs, activeIndex, fn));
  }

  function movePlayer(id: OffenseId | DefenseId, pos: Point) {
    setFrames((fs) =>
      scouting && id.startsWith("X")
        ? movePlayerAndFollow(fs, activeIndex, id, pos)
        : defenderFollows
          ? movePlayerWithDefender(fs, activeIndex, id, pos)
          : movePlayerAcrossFrames(fs, activeIndex, id, pos),
    );
  }

  function addLine(line: Omit<DrawnLine, "id">): string {
    recordHistory();
    const id = nextLineId();
    updateActive((f) => ({ ...f, lines: addTimedLine(f.lines, { ...line, id }, newLineMode) }));
    return id;
  }

  function eraseLine(id: string) {
    recordHistory();
    updateActive((f) => ({ ...f, lines: removeTimedLine(f.lines, id) }));
    setSelectedLineId((s) => (s === id ? null : s));
    setPickedIds((ids) => ids.filter((x) => x !== id));
  }

  /** Applies a check's one-tap fix: unlike a manual drag, this is allowed to also correct the line's color, since the point of the fix is to put the pass right, not just move it. */
  function applyFix(fix: PlayFix) {
    recordHistory();
    haptic("tap");
    setFrames((fs) =>
      fs.map((f, i) =>
        i !== fix.step
          ? f
          : { ...f, lines: f.lines.map((l) => (l.id !== fix.lineId ? l : { ...l, points: [fix.point, ...l.points.slice(1)], color: fix.color })) },
      ),
    );
  }

  /** A line's color is fixed once drawn — only ever set at creation, never re-derived from proximity when you drag a handle afterward. */
  function editLineEndpoint(lineId: string, which: "start" | "end", point: Point) {
    recordHistory();
    haptic("tap");
    updateActive((f) => ({
      ...f,
      lines: f.lines.map((l) => {
        if (l.id !== lineId) return l;
        const points = which === "start" ? [point, ...l.points.slice(1)] : [...l.points.slice(0, -1), point];
        return { ...l, points };
      }),
    }));
  }

  /** Dragging an interior point (moves it) or the dashed synthetic midpoint of a still-straight line (inserts a real point there, curving it). One history snapshot, same as any other single-gesture edit. */
  function editLineMidpoint(lineId: string, index: number, point: Point, insert: boolean) {
    recordHistory();
    haptic("tap");
    updateActive((f) => ({
      ...f,
      lines: f.lines.map((l) => {
        if (l.id !== lineId) return l;
        const points = insert ? [...l.points.slice(0, index), point, ...l.points.slice(index)] : l.points.map((pt, i) => (i === index ? point : pt));
        return { ...l, points };
      }),
    }));
  }

  /** Cut/screen/dribble, pressed down directly on a player: relocates him AND adds a line tracing the drag, as one gesture — one history snapshot, not two. Reuses movePlayerAcrossFrames so any OTHER line already touching his old spot (in this step or an adjacent one) still reattaches exactly like a plain Move drag. */
  function dragDrawPlayer(id: OffenseId | DefenseId, finalPos: Point, line: Omit<DrawnLine, "id">) {
    recordHistory();
    haptic("tap");
    setFrames((fs) => {
      const moved = movePlayerAcrossFrames(fs, activeIndex, id, finalPos);
      return moved.map((f, i) => (i === activeIndex ? { ...f, lines: addTimedLine(f.lines, { ...line, id: nextLineId() }, newLineMode) } : f));
    });
  }

  function saveLabel(d: LabelDraft) {
    const target = labelSheet;
    if (!target) return;
    recordHistory();
    if (target.id) updateActive((f) => updateLabel(f, target.id!, { text: d.text, forId: d.forId }));
    else if (target.pos) updateActive((f) => addLabel(f, { id: nextLabelId(), kind: d.kind, text: d.text, forId: d.forId, pos: target.pos! }));
  }

  function moveLabel(id: string, pos: Point) {
    recordHistory();
    updateActive((f) => updateLabel(f, id, { pos }));
  }

  function eraseLabel(id: string) {
    recordHistory();
    updateActive((f) => removeLabel(f, id));
  }

  function changeLineType(lineId: string, type: LineType) {
    recordHistory();
    updateActive((f) => ({ ...f, lines: f.lines.map((l) => (l.id === lineId ? { ...l, type } : l)) }));
  }

  function straightenLine(lineId: string) {
    recordHistory();
    updateActive((f) => ({
      ...f,
      lines: f.lines.map((l) => (l.id === lineId && l.points.length > 2 ? { ...l, points: [l.points[0], l.points[l.points.length - 1]] } : l)),
    }));
  }

  function removeLinePoint(lineId: string, index: number) {
    recordHistory();
    haptic("tap");
    updateActive((f) => ({
      ...f,
      lines: f.lines.map((l) => (l.id === lineId && index > 0 && index < l.points.length - 1 ? { ...l, points: l.points.filter((_, i) => i !== index) } : l)),
    }));
  }

  function changeLineStep(lineId: string, step: number | "new") {
    recordHistory();
    updateActive((f) => ({ ...f, lines: setLineStep(f.lines, lineId, step) }));
  }

  function changeLineLag(lineId: string, lag: 0 | Lag) {
    recordHistory();
    updateActive((f) => ({ ...f, lines: setLineLag(f.lines, lineId, lag) }));
  }

  function applySay(result: SayResult) {
    recordHistory();
    setFrames((fs) => [...fs.slice(0, activeIndex), ...result.frames]);
    setSelected(null);
    setSelectedLineId(null);
    setPickedIds([]);
  }

  function moveLineSlot(lineId: string, step: number | "new", lag: 0 | Lag) {
    recordHistory();
    updateActive((f) => ({ ...f, lines: setLineSlot(f.lines, lineId, step, lag) }));
  }

  /** Jumps to a bar's step and selects it, from the whole-play timeline — unlike goToFrame, this keeps the selection. */
  function selectLineAt(frameIndex: number, lineId: string) {
    setActiveIndex(frameIndex);
    setSelectedLineId(lineId);
    setPickedIds([]);
    setMismatch(null);
  }

  function moveLineSlotAt(frameIndex: number, lineId: string, step: number | "new", lag: 0 | Lag) {
    recordHistory();
    setFrames((fs) => fs.map((f, i) => (i === frameIndex ? { ...f, lines: setLineSlot(f.lines, lineId, step, lag) } : f)));
  }

  /** Clicking a step's header on the whole-play timeline jumps the court to it, same as tapping its chip. */
  function jumpToStep(frameIndex: number) {
    goToFrame(frameIndex);
    setSelected(null);
  }

  /** Only one of the two timing panels makes sense open at once — they'd otherwise fight for the same space on a phone. */
  function toggleLanes() {
    setLanesOpen((v) => {
      if (!v) setTimelineOpen(false);
      return !v;
    });
  }

  function toggleTimeline() {
    setTimelineOpen((v) => {
      if (!v) setLanesOpen(false);
      return !v;
    });
  }

  function changeTool(t: Tool) {
    setTool(t);
    setPickedIds([]);
    setMismatch(null);
  }

  function togglePicked(id: string) {
    haptic("tap");
    setPickedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  function groupPicked(how: "together" | "order") {
    recordHistory();
    haptic("tap");
    updateActive((f) => ({ ...f, lines: how === "together" ? runTogether(f.lines, pickedIds) : inTappedOrder(f.lines, pickedIds) }));
  }

  function toggleMulti() {
    haptic("tap");
    setMulti((m) => !m);
    setPickedIds([]);
    setSelectedLineId(null);
  }

  function setCoverage(id: DefenseId, coverage: Coverage) {
    updateActive((f) => ({ ...f, defense: f.defense.map((d) => (d.id === id ? { ...d, coverage } : d)) }));
  }

  function setMan(id: DefenseId, man: OffenseId) {
    updateActive((f) => ({ ...f, defense: f.defense.map((d) => (d.id === id ? { ...d, man } : d)) }));
  }

  function giveBall(id: OffenseId) {
    updateActive((f) => ({ ...f, ballHolder: id }));
  }

  /** Where a player actually stands right now — an offensive player's own pos, or a defender's live resolved spot (which may come from a coverage formula, not a stored field). The one source both nudge and swap read from before moving anyone. */
  function currentPos(id: OffenseId | DefenseId): Point | undefined {
    return id.startsWith("O") ? frame.offense.find((o) => o.id === id)?.pos : resolveDefense(frame).find((d) => d.id === id)?.pos;
  }

  function nudgePlayer(id: OffenseId | DefenseId, dx: number, dy: number) {
    const pos = currentPos(id);
    if (!pos) return;
    haptic("tap");
    recordHistory();
    movePlayer(id, { x: pos.x + dx, y: pos.y + dy });
  }

  /** Trades two players' spots in this step — each keeps his own identity (the ball, his coverage choice, everything), just standing where the other used to. Any line drawn onto either of them follows, the same as a drag. */
  function swapPlayers(a: OffenseId | DefenseId, b: OffenseId | DefenseId) {
    const posA = currentPos(a);
    const posB = currentPos(b);
    if (!posA || !posB) return;
    haptic("tap");
    recordHistory();
    movePlayer(a, posB);
    movePlayer(b, posA);
  }

  function setNote(note: string) {
    updateActive((f) => ({ ...f, note }));
  }

  function addFrame() {
    recordHistory();
    setFrames((fs) => [...fs, nextFrame(fs[fs.length - 1])]);
    goToFrame(frames.length);
    setSelected(null);
  }

  function duplicateFrame(index: number) {
    recordHistory();
    setFrames((fs) => duplicateFrameAt(fs, index));
    goToFrame(index + 1);
    setSelected(null);
  }

  function deleteFrame(index: number) {
    if (frames.length <= 1) return;
    recordHistory();
    const newLength = frames.length - 1;
    setFrames((fs) => removeFrameAt(fs, index));
    setActiveIndex((i) => Math.min(i > index ? i - 1 : i, newLength - 1));
    setSelectedLineId(null);
    setSelected(null);
  }

  function moveFrameTo(from: number, to: number) {
    if (from === to || to < 0 || to >= frames.length) return;
    recordHistory();
    setFrames((fs) => moveFrame(fs, from, to));
    goToFrame(to);
    setSelected(null);
  }

  function insertFormation(formation: Formation) {
    recordHistory();
    haptic("tap");
    const inserted = formationFrame(formation, frame);
    setFrames((fs) => {
      const next = [...fs];
      next.splice(activeIndex + 1, 0, inserted);
      return next;
    });
    goToFrame(activeIndex + 1);
    setSelected(null);
  }

  function flip() {
    haptic("tap");
    recordHistory();
    setFrames((fs) => mirrorFrames(fs));
  }

  function addPlayer(role: "offense" | "defense", id: OffenseId | DefenseId) {
    haptic("tap");
    recordHistory();
    setFrames((fs) => (role === "offense" ? addOffense(fs, id as OffenseId) : addDefense(fs, id as DefenseId)));
  }

  function lineUpDefense() {
    haptic("tap");
    recordHistory();
    setFrames((fs) => matchDefense(fs));
  }

  function removePlayer(role: "offense" | "defense", id: OffenseId | DefenseId) {
    haptic("tap");
    recordHistory();
    setFrames((fs) => (role === "offense" ? removeOffense(fs, id as OffenseId) : removeDefense(fs, id as DefenseId)));
    setSelected((s) => (s === id ? null : s));
  }

  async function save(): Promise<boolean> {
    if (!canSave) return false;
    const savingSnapshot = snapshot;
    haptic("tap");
    setSaveState("saving");
    setSaveError(null);
    const keys = keysText.split("\n").map((k) => k.trim()).filter(Boolean);
    let result: { error: string | null };
    if (scouting) {
      result = await saveScoutDiagram(teamId, scouting.noteId, { id: scouting.diagramId, section: scouting.section, title: name, caption: about, frames });
    } else if (diagram) {
      const minutes = minutesText.trim() ? Number(minutesText) : null;
      const saved = await saveDiagramAction(teamId, diagramId, { kind, name, about, keys, tags: parseTags(tagsText), minutes: minutes != null && Number.isFinite(minutes) ? minutes : null, court, frames });
      if (saved.id && saved.id !== diagramId) {
        setDiagramId(saved.id);
        window.history.replaceState(null, "", `/teams/${teamId}/plays/designer?diagram=${saved.id}`);
      }
      result = saved;
    } else if (customPlay) {
      const saved = await saveCustomPlayAction(teamId, customPlayId, { category, name, vs, about, keys, frames });
      if (saved.id && saved.id !== customPlayId) {
        setCustomPlayId(saved.id);
        window.history.replaceState(null, "", `/teams/${teamId}/plays/designer?custom=${saved.id}`);
      }
      result = saved;
    } else {
      result = await savePlayEditAction(teamId, libraryPlayId!, { name, vs, about, keys, frames });
    }
    if (result.error) {
      setSaveState("idle");
      setSaveError(result.error);
      return false;
    }
    setSavedSnapshot(savingSnapshot);
    setSaveState("saved");
    if (!scouting) setTimeout(() => setSaveState("idle"), 2000);
    return true;
  }

  async function saveAndLeave() {
    if (!scouting) return;
    if (await save()) navigate(scouting.backHref);
    else setLeaveOpen(false);
  }

  async function saveMaster() {
    if (!libraryPlayId) return;
    if (!masterConfirmArmed) {
      haptic("tap");
      setMasterConfirmArmed(true);
      return;
    }
    haptic("tap");
    setMasterSaveState("saving");
    setMasterSaveError(null);
    const keys = keysText.split("\n").map((k) => k.trim()).filter(Boolean);
    const result = await saveMasterOverrideAction(teamId, libraryPlayId, { name, vs, about, keys, frames });
    setMasterConfirmArmed(false);
    if (result.error) {
      setMasterSaveState("idle");
      setMasterSaveError(result.error);
      return;
    }
    setMasterSaveState("saved");
    setTimeout(() => setMasterSaveState("idle"), 2000);
  }

  async function removeDiagram() {
    if (!diagram) return;
    if (!diagramId) {
      navigate(`/teams/${teamId}/plays/drills`);
      return;
    }
    if (!diagramDeleteArmed) {
      haptic("tap");
      setDiagramDeleteArmed(true);
      return;
    }
    haptic("tap");
    setDiagramDeleting(true);
    const result = await deleteDiagramAction(teamId, diagramId);
    if (result.error) {
      setDiagramDeleting(false);
      setDiagramDeleteArmed(false);
      setSaveError(result.error);
      return;
    }
    navigate(`/teams/${teamId}/plays/drills`);
  }

  async function removeCustomPlay() {
    if (!customPlay) return;
    if (!customPlayId) {
      navigate(`/teams/${teamId}/plays`);
      return;
    }
    if (!diagramDeleteArmed) {
      haptic("tap");
      setDiagramDeleteArmed(true);
      return;
    }
    haptic("tap");
    setDiagramDeleting(true);
    const result = await deleteCustomPlayAction(teamId, customPlayId);
    if (result.error) {
      setDiagramDeleting(false);
      setDiagramDeleteArmed(false);
      setSaveError(result.error);
      return;
    }
    navigate(`/teams/${teamId}/plays`);
  }

  async function removeLibraryPlay() {
    if (!libraryPlayId) return;
    if (!diagramDeleteArmed) {
      haptic("tap");
      setDiagramDeleteArmed(true);
      return;
    }
    haptic("tap");
    setDiagramDeleting(true);
    const result = await deleteLibraryPlayAction(teamId, libraryPlayId);
    if (result.error) {
      setDiagramDeleting(false);
      setDiagramDeleteArmed(false);
      setSaveError(result.error);
      return;
    }
    navigate(`/teams/${teamId}/plays`);
  }

  async function removeScoutDiagram() {
    if (!scouting) return;
    if (!scoutDeleteArmed) {
      haptic("tap");
      setScoutDeleteArmed(true);
      return;
    }
    haptic("tap");
    setScoutDeleting(true);
    const result = await deleteScoutDiagram(teamId, scouting.noteId, scouting.diagramId);
    if (result.error) {
      setScoutDeleting(false);
      setScoutDeleteArmed(false);
      setSaveError(result.error);
      return;
    }
    window.location.href = scouting.backHref;
  }

  /** Deletes this team's own saved edit, falling back to the master copy (or the stock library version, if nobody's corrected that either) — for undoing a drift you didn't mean to save, not something to reach for by accident. Reloads on success since the reverted data comes from the server, not anything already sitting in this component's state. */
  async function resetToDefault() {
    if (!libraryPlayId) return;
    if (!resetConfirmArmed) {
      haptic("tap");
      setResetConfirmArmed(true);
      return;
    }
    haptic("tap");
    setResetState("resetting");
    setResetError(null);
    const result = await resetPlayEditAction(teamId, libraryPlayId);
    if (result.error) {
      setResetConfirmArmed(false);
      setResetState("idle");
      setResetError(result.error);
      return;
    }
    window.location.reload();
  }

  if (mode === "film") {
    return <FilmPlayer frames={frames} onExit={() => setMode("edit")} region={region} onFlip={flip} startAtStep={activeIndex} />;
  }

  return (
    <div className="fixed inset-0 z-0 flex flex-col overflow-hidden bg-background text-foreground">
      <div className="shrink-0 border-b border-line bg-surface/80 px-4 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={scouting ? scouting.backHref : diagram ? `/teams/${teamId}/plays/drills` : `/teams/${teamId}/plays`}
            onClick={(e) => {
              if (scouting && dirty) {
                e.preventDefault();
                setLeaveOpener(e.currentTarget);
                setLeaveOpen(true);
              }
            }}
            className="text-sm font-bold text-foreground-dim hover:text-foreground"
          >
            {scouting ? `← ${scouting.backLabel}` : diagram ? "← Drills" : "← Playbook"}
          </Link>
          {scouting && !dirty && (
            <Link
              href={scouting.backHref}
              className="rounded-full bg-accent px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-on-accent"
            >
              {saveState === "saved" ? "Saved · Back to report" : "Done"}
            </Link>
          )}
          {canSave && !(scouting && !dirty) && (
            <button
              type="button"
              onClick={save}
              disabled={saveState === "saving"}
              className="rounded-full bg-accent px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-on-accent disabled:opacity-60"
            >
              {saveState === "saving" ? "Saving…" : scouting ? "Save diagram" : saveState === "saved" ? "Saved" : "Save"}
            </button>
          )}
        </div>
        {saveError && <FormError className="mt-1">{saveError}</FormError>}
        <div className="mt-1 flex items-center justify-between gap-3">
          {canSave ? (
            <button
              type="button"
              onClick={(e) => {
                haptic("tap");
                setDetailsOpener(e.currentTarget);
                setDetailsOpen(true);
              }}
              className="flex min-w-0 items-center gap-1.5 text-left"
            >
              <span className="truncate text-[15px] font-bold text-foreground">{name}</span>
              <PencilIcon className="h-3 w-3 shrink-0 text-foreground-mute" />
            </button>
          ) : (
            <h1 className="truncate text-[15px] font-bold text-foreground">{name}</h1>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={undo}
              disabled={!past.length}
              aria-label="Undo"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-line-strong text-foreground-dim hover:border-accent hover:text-accent disabled:opacity-30"
            >
              <UndoIcon className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!future.length}
              aria-label="Redo"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-line-strong text-foreground-dim hover:border-accent hover:text-accent disabled:opacity-30"
            >
              <RedoIcon className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setFitToPlay(false);
                setCourt((c) => (c === "half" ? "full" : "half"));
              }}
              aria-label={court === "half" ? "Showing a half court, switch to the full court" : "Showing the full court, switch to a half court"}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                !fitToPlay && court === "half" ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim hover:border-accent hover:text-accent"
              }`}
            >
              {court === "half" ? "Half" : "Full"}
            </button>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setFitToPlay((f) => !f);
              }}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                fitToPlay ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim hover:border-accent hover:text-foreground-dim"
              }`}
            >
              <CropIcon className="h-3 w-3" />
              {fitToPlay ? "Full court" : "Fit to play"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                haptic("tap");
                setSayOpener(e.currentTarget);
                setSayOpen(true);
              }}
              className="flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
            >
              Say it
            </button>
            <button
              type="button"
              onClick={(e) => {
                haptic("tap");
                setChecksOpener(e.currentTarget);
                setChecksOpen(true);
              }}
              aria-label={issues.length ? `Play checks, ${issues.length} to look at` : "Play checks, all clear"}
              className="flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
            >
              Checks
              <span className={`rounded-full px-1.5 text-[10px] ${issues.length ? "bg-accent text-white" : "bg-raised text-foreground-mute"}`}>{issues.length || "OK"}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                haptic("tap");
                openLabels(e.currentTarget);
              }}
              aria-label="Choose how players are shown"
              className="flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
            >
              {labelMode === "numbers" ? "1–5" : labelMode === "jersey" ? "Jersey" : "Names"}
            </button>
            <button
              type="button"
              onClick={flip}
              aria-label="Flip to the other side of the court"
              className="flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
            >
              <FlipIcon className="h-3 w-3" />
              Flip
            </button>
          </div>
        </div>
      </div>

      {sayOpen && <SaySheet base={frame} later={frames.length - 1 - activeIndex} onApply={applySay} onClose={() => setSayOpen(false)} opener={sayOpener} />}

      {checksOpen && (
        <ChecksSheet
          issues={issues}
          onGo={(step) => {
            goToFrame(step);
            setSelected(null);
          }}
          onFix={applyFix}
          onClose={() => setChecksOpen(false)}
          opener={checksOpener}
        />
      )}

      {leaveOpen && scouting && (
        <Sheet title="Unsaved changes" onClose={() => setLeaveOpen(false)} opener={leaveOpener}>
          <div className="space-y-2">
            <p className="text-sm text-foreground-dim">You changed this diagram since you last saved.</p>
            <Button block onClick={saveAndLeave} disabled={saveState === "saving"}>
              {saveState === "saving" ? "Saving…" : "Save and go back to the report"}
            </Button>
            <Button variant="secondary" block onClick={() => navigate(scouting.backHref)} disabled={saveState === "saving"}>
              Discard changes
            </Button>
            <Button variant="secondary" block onClick={() => setLeaveOpen(false)} disabled={saveState === "saving"}>
              Keep editing
            </Button>
          </div>
        </Sheet>
      )}

      {detailsOpen && (
        <Sheet
          title={scouting ? "Diagram details" : diagram ? (kind === "drill" ? "Drill details" : "Diagram details") : "Play details"}
          onClose={() => {
            setDetailsOpen(false);
            setMasterConfirmArmed(false);
            setMasterSaveError(null);
          }}
          opener={detailsOpener}
        >
          <div className="space-y-3">
            {scouting && (
              <div className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs leading-relaxed text-foreground-dim">
                <p className="font-bold text-foreground">Drawing their play</p>
                <p className="mt-1">Drag a player to place him. Pick Pass, Handoff, Cut, Dribble, Screen or Shot, then drag to draw it. Label puts words on the court, and Sub in shows who comes in for whom. Add a step with the + in the step strip. Moving a defender also moves his later steps with him. Tap Save diagram when you are done.</p>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Play name" />
            </div>
            {!scouting && !diagram && (
              <div className="space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Situation (shown as the card subtitle)</label>
                <Input value={vs} onChange={(e) => setVs(e.target.value)} placeholder="vs Man, vs 2-3 Zone, Baseline OB…" />
              </div>
            )}
            {customPlay && (
              <div className="space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Where it lives in the playbook</label>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(PLAY_CATEGORY_LABEL) as PlayCategory[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      aria-pressed={category === c}
                      className={`rounded-full border px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide ${category === c ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim"}`}
                    >
                      {PLAY_CATEGORY_LABEL[c]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">{scouting ? "Caption (printed under the diagram)" : "What it is for"}</label>
              <TextArea
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                rows={3}
                placeholder={scouting ? "What this shows and what we do about it." : "One or two sentences a player reads first."}
              />
            </div>
            {!scouting && (
              <div className="space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Coaching points — one per line</label>
                <TextArea
                  value={keysText}
                  onChange={(e) => setKeysText(e.target.value)}
                  rows={5}
                  placeholder={diagram ? "Chin the ball before every pivot.\nCall the screen early." : "Screener: hold until contact.\nCutter: set up the defender first."}
                />
              </div>
            )}
            {diagram && (
              <div className="space-y-3 border-t border-line pt-3">
                <div className="flex gap-2">
                  {(["drill", "board"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      aria-pressed={kind === k}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-extrabold uppercase tracking-wide ${kind === k ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim"}`}
                    >
                      {k === "drill" ? "Drill" : "Whiteboard"}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Minutes</label>
                    <Input value={minutesText} onChange={(e) => setMinutesText(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="10" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Court</label>
                    <div className="flex gap-1.5">
                      {(["half", "full"] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCourt(c)}
                          aria-pressed={court === c}
                          className={`flex-1 rounded-xl border px-2 py-2 text-xs font-extrabold uppercase tracking-wide ${court === c ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim"}`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Tags — separated by commas</label>
                  <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="Warm-up, Ball handling, 3 on 3" />
                </div>
                {equipmentSummary(frames) && <p className="text-[11px] text-foreground-mute">Needs: {equipmentSummary(frames)}</p>}
              </div>
            )}

            <div className="space-y-3 border-t border-line pt-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Roster — up to 5 a side</p>
              <RosterRow label="Offense" ids={OFFENSE_IDS} onCourt={frames[0].offense.map((o) => o.id)} color="offense" onAdd={(id) => addPlayer("offense", id)} onRemove={(id) => removePlayer("offense", id)} />
              <RosterRow label="Defense" ids={DEFENSE_IDS} onCourt={frames[0].defense.map((d) => d.id)} color="defense" onAdd={(id) => addPlayer("defense", id)} onRemove={(id) => removePlayer("defense", id)} />
              <Button variant="secondary" size="sm" onClick={lineUpDefense}>
                Add matched defense
              </Button>
              <p className="text-[11px] text-foreground-mute">Applies to the whole play, not just this step — tap a player on court to drop him, tap an empty slot to bring him back.</p>
            </div>

            {diagram ? (
              <div className="space-y-2 border-t border-line pt-3">
                {diagramDeleteArmed ? (
                  <div role="alertdialog" aria-label="Delete this drill?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                    <p className="text-center text-xs font-semibold text-foreground">Delete this {kind === "drill" ? "drill" : "diagram"}? Practice plans using it lose the picture.</p>
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" className="flex-1" onClick={removeDiagram} disabled={diagramDeleting}>
                        {diagramDeleting ? "Deleting…" : "Yes, delete"}
                      </Button>
                      <Button variant="secondary" size="sm" className="flex-1" onClick={() => setDiagramDeleteArmed(false)} disabled={diagramDeleting}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" block onClick={removeDiagram}>
                    {diagramId ? "Delete" : "Discard"} {kind === "drill" ? "drill" : "diagram"}
                  </Button>
                )}
              </div>
            ) : scouting ? (
              <div className="space-y-2 border-t border-line pt-3">
                {scoutDeleteArmed ? (
                  <div role="alertdialog" aria-label="Delete this diagram?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                    <p className="text-center text-xs font-semibold text-foreground">Delete this diagram from the report?</p>
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" className="flex-1" onClick={removeScoutDiagram} disabled={scoutDeleting}>
                        {scoutDeleting ? "Deleting…" : "Yes, delete"}
                      </Button>
                      <Button variant="secondary" size="sm" className="flex-1" onClick={() => setScoutDeleteArmed(false)} disabled={scoutDeleting}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" block onClick={removeScoutDiagram}>
                    Delete diagram
                  </Button>
                )}
              </div>
            ) : customPlay ? (
              <div className="space-y-2 border-t border-line pt-3">
                {diagramDeleteArmed ? (
                  <div role="alertdialog" aria-label="Delete this play?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                    <p className="text-center text-xs font-semibold text-foreground">Delete this play? A gameday sheet or printed playbook using it loses it.</p>
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" className="flex-1" onClick={removeCustomPlay} disabled={diagramDeleting}>
                        {diagramDeleting ? "Deleting…" : "Yes, delete"}
                      </Button>
                      <Button variant="secondary" size="sm" className="flex-1" onClick={() => setDiagramDeleteArmed(false)} disabled={diagramDeleting}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" block onClick={removeCustomPlay}>
                    {customPlayId ? "Delete" : "Discard"} play
                  </Button>
                )}
              </div>
            ) : (
              <>
            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-[11px] text-foreground-mute">
                Corrects the shared default every team starts from, not just your team&apos;s copy. A team with its own edit to this play keeps it.
              </p>
              {masterConfirmArmed ? (
                <div role="alertdialog" aria-label="Update the master copy for every team?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                  <p className="text-center text-xs font-semibold text-foreground">Update the master copy for every team?</p>
                  <div className="mt-2 flex gap-2">
                    <Button variant="danger" size="sm" className="flex-1" onClick={saveMaster} disabled={masterSaveState === "saving"}>
                      {masterSaveState === "saving" ? "Updating…" : "Yes, update"}
                    </Button>
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setMasterConfirmArmed(false)} disabled={masterSaveState === "saving"}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="secondary" size="sm" block onClick={saveMaster}>
                  {masterSaveState === "saved" ? "Master copy updated" : "Update master copy"}
                </Button>
              )}
              {masterSaveError && <FormError className="mt-1">{masterSaveError}</FormError>}
            </div>

            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-[11px] text-foreground-mute">
                Drops your team&apos;s own saved edit to this play and falls back to the master copy (or the stock version, if nobody&apos;s corrected that). For undoing a drift you didn&apos;t mean to save — not for every small tweak.
              </p>
              {resetConfirmArmed ? (
                <div role="alertdialog" aria-label="Drop your team's edit and go back to the default?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                  <p className="text-center text-xs font-semibold text-foreground">Drop your team&apos;s edit and go back to the default?</p>
                  <div className="mt-2 flex gap-2">
                    <Button variant="danger" size="sm" className="flex-1" onClick={resetToDefault} disabled={resetState === "resetting"}>
                      {resetState === "resetting" ? "Resetting…" : "Yes, reset"}
                    </Button>
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setResetConfirmArmed(false)} disabled={resetState === "resetting"}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="secondary" size="sm" block onClick={resetToDefault}>
                  Reset to default
                </Button>
              )}
              {resetError && <FormError className="mt-1">{resetError}</FormError>}
            </div>

            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-[11px] text-foreground-mute">
                Removes this play from the library for every team, not just yours. The frames and coaching points are gone from every playbook, gameday sheet and shared link.
              </p>
              {diagramDeleteArmed ? (
                <div role="alertdialog" aria-label="Delete this play from the library?" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                  <p className="text-center text-xs font-semibold text-foreground">Delete this play from the library for every team? This cannot be undone from here.</p>
                  <div className="mt-2 flex gap-2">
                    <Button variant="danger" size="sm" className="flex-1" onClick={removeLibraryPlay} disabled={diagramDeleting}>
                      {diagramDeleting ? "Deleting…" : "Yes, delete"}
                    </Button>
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setDiagramDeleteArmed(false)} disabled={diagramDeleting}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="secondary" size="sm" block onClick={removeLibraryPlay}>
                  Delete from library
                </Button>
              )}
              {saveError && <FormError className="mt-1">{saveError}</FormError>}
            </div>
              </>
            )}
          </div>
        </Sheet>
      )}

      {/* Phone: court on top, steps and tools stacked under it. iPad landscape (wide): court takes the left, steps and tools live in a rail on the right so the court gets the full height.
          A floor on this row's height keeps the court usable even when the caption/chips/timeline below and the line inspector inside it are all open at once — the rest scrolls instead. */}
      <div className="flex min-h-[320px] flex-1 flex-col wide:flex-row">
      {/* min-w-0: without it, this column's content (the line inspector especially, once it's one wide
          scrollable row) can report a preferred width wider than its fair share, pushing the rail beside
          it off past the viewport edge instead of scrolling within its own bounds. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <PlayCourt
          frame={frame}
          tool={tool}
          dragging={dragging}
          onTapPlayer={setSelected}
          onMovePlayer={movePlayer}
          onDragStateChange={handleDragStateChange}
          onAddLine={addLine}
          onEraseLine={eraseLine}
          selectedLineId={selectedLineId}
          onSelectLine={setSelectedLineId}
          onEditLineEndpoint={editLineEndpoint}
          onLineMismatchEndpoint={setMismatch}
          onDragDrawPlayer={dragDrawPlayer}
          onEditLineMidpoint={editLineMidpoint}
          onRemoveLinePoint={removeLinePoint}
          multiSelect={multi}
          pickedLineIds={pickedIds}
          onToggleLine={togglePicked}
          stepBadges={stepBadges}
          snapSpots={snap}
          locked={locked}
          ghost={ghostOn && activeIndex > 0 ? frames[activeIndex - 1] : undefined}
          onPlaceLabel={(kind, pos) => setLabelSheet({ kind, pos })}
          onTapLabel={(id) => {
            const l = frame.labels?.find((x) => x.id === id);
            if (l) setLabelSheet({ kind: l.kind, id });
          }}
          onMoveLabel={moveLabel}
          onEraseLabel={eraseLabel}
          region={region}
          onEditFrame={editBoard}
          inkColor={inkColor}
          showDefense={showDefense}
        />
        {mismatch && (
          <div role="alert" className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl border border-accent bg-background px-3 py-2 shadow-lg">
            <span className="text-xs font-semibold text-foreground">No one&apos;s standing there — move {mismatch.playerId} here?</span>
            <div className="flex shrink-0 gap-1.5">
              <Button
                size="sm"
                onClick={() => {
                  movePlayer(mismatch.playerId, mismatch.point);
                  setMismatch(null);
                }}
              >
                Move here
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setMismatch(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        )}
      </div>

      {lanesOpen && (
        <BeatLanes frame={frame} prev={frames[activeIndex - 1]} next={frames[activeIndex + 1]} selectedLineId={selectedLineId} onSelect={setSelectedLineId} onMove={moveLineSlot} onClose={() => setLanesOpen(false)} />
      )}

      {multi ? (
        <PickBar count={pickedIds.length} onTogether={() => groupPicked("together")} onOrder={() => groupPicked("order")} onClear={() => setPickedIds([])} />
      ) : (
        selectedLine && (
          <LineInspector
            line={selectedLine}
            lines={frame.lines}
            prevStep={frames[activeIndex - 1]}
            frame={frame}
            nextStep={frames[activeIndex + 1]}
            stepNumber={activeIndex + 1}
            onType={(t) => changeLineType(selectedLine.id, t)}
            onStep={(n) => changeLineStep(selectedLine.id, n)}
            onLag={(l) => changeLineLag(selectedLine.id, l)}
            onStraighten={() => straightenLine(selectedLine.id)}
            onDelete={() => eraseLine(selectedLine.id)}
            onClose={() => setSelectedLineId(null)}
          />
        )
      )}

      <div className="wide:hidden">
        <DrawOptions snap={snap} locked={locked} ghost={ghostOn} follow={defenderFollows} showDefense={showDefense} onGhost={() => setGhostOn((v) => !v)} onFollow={() => setDefenderFollows((v) => !v)} onShowDefense={() => setShowDefense((v) => !v)} multi={multi} lanes={lanesOpen} timeline={timelineOpen} mode={newLineMode} onLanes={toggleLanes} onTimeline={toggleTimeline} onSnap={() => setSnap((v) => !v)} onLock={() => setLocked((v) => !v)} onMulti={toggleMulti} onMode={setNewLineMode} />
      </div>

      </div>

      <div className="flex shrink-0 flex-col wide:w-80 wide:overflow-y-auto wide:overscroll-contain wide:border-l wide:border-line">
      <Toolbar tool={tool} onSelect={changeTool} inkColor={inkColor} onInkColor={setInkColor} />
      <div className="hidden wide:block">
        <DrawOptions snap={snap} locked={locked} ghost={ghostOn} follow={defenderFollows} showDefense={showDefense} onGhost={() => setGhostOn((v) => !v)} onFollow={() => setDefenderFollows((v) => !v)} onShowDefense={() => setShowDefense((v) => !v)} multi={multi} lanes={lanesOpen} timeline={timelineOpen} mode={newLineMode} onLanes={toggleLanes} onTimeline={toggleTimeline} onSnap={() => setSnap((v) => !v)} onLock={() => setLocked((v) => !v)} onMulti={toggleMulti} onMode={setNewLineMode} stacked />
      </div>
      </div>
      </div>

      {/* Full width regardless of layout: the step's caption and the whole-play timeline both benefit from the extra room.
          The caption and chips below are shrink-0 — always full size, never clipped. The timeline (when open) is the
          one flexible child: it gives up height before anything else does, and scrolls its own rows internally once
          squeezed, instead of the caption/chips getting swept along with it in one shared scroll. */}
      <div className="flex min-h-0 shrink flex-col">
      <div className="flex shrink-0 items-center gap-2 border-t border-line bg-background/95 px-3 py-2">
        <input
          value={frame?.note ?? ""}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Coaching note for this frame…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
        />
        {noteSuggestion && noteSuggestion !== frame?.note && (
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              setNote(noteSuggestion);
            }}
            title={noteSuggestion}
            className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-accent hover:text-accent"
          >
            Write it
          </button>
        )}
      </div>

      <FrameStrip
        frames={frames}
        activeIndex={activeIndex}
        onSelect={(i) => {
          goToFrame(i);
          setSelected(null);
        }}
        onAddFrame={addFrame}
        onDuplicateFrame={duplicateFrame}
        onDeleteFrame={deleteFrame}
        onMoveFrame={moveFrameTo}
        onInsertFormation={insertFormation}
        onPlay={() => setMode("film")}
      />

      {timelineOpen && (
        <PlayTimeline frames={frames} activeIndex={activeIndex} selectedLineId={selectedLineId} onSelect={selectLineAt} onMove={moveLineSlotAt} onJumpStep={jumpToStep} onClose={() => setTimelineOpen(false)} />
      )}
      </div>

      {labelSheet && (
        <LabelSheet
          kind={labelSheet.kind}
          initial={labelSheet.id ? frame.labels?.find((l) => l.id === labelSheet.id) : undefined}
          onSave={saveLabel}
          onDelete={labelSheet.id ? () => eraseLabel(labelSheet.id!) : undefined}
          onClose={() => setLabelSheet(null)}
        />
      )}

      {selected && (
        <PlayerSheet
          frame={frame}
          selected={selected}
          opener={null}
          onClose={() => setSelected(null)}
          onSetCoverage={setCoverage}
          onSetMan={setMan}
          onGiveBall={giveBall}
          onNudge={nudgePlayer}
          onSwap={swapPlayers}
          onPickAction={(t) => {
            changeTool(t);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function UndoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a6 6 0 0 1 0 12h-1" />
    </svg>
  );
}

function RedoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9a6 6 0 0 0 0 12h1" />
    </svg>
  );
}

function CropIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </svg>
  );
}

function FlipIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 3 4 7l4 4" />
      <path d="M4 7h11a5 5 0 0 1 5 5" />
      <path d="M16 21l4-4-4-4" />
      <path d="M20 17H9a5 5 0 0 1-5-5" />
    </svg>
  );
}

const ROSTER_FILL = { offense: "#dc2626", defense: "#17306b" } as const;

function RosterRow<T extends string>({
  label,
  ids,
  onCourt,
  color,
  onAdd,
  onRemove,
}: {
  label: string;
  ids: readonly T[];
  onCourt: T[];
  color: "offense" | "defense";
  onAdd: (id: T) => void;
  onRemove: (id: T) => void;
}) {
  const present = new Set(onCourt);
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-14 shrink-0 text-xs font-bold text-foreground-dim">
        {label} <span className="text-foreground-mute">({onCourt.length}/5)</span>
      </span>
      <div className="flex flex-1 gap-1.5">
        {ids.map((id) => {
          const isOn = present.has(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => (isOn ? onRemove(id) : onAdd(id))}
              aria-label={`${isOn ? "Remove" : "Add"} ${label} ${id.slice(1)}`}
              className={
                isOn
                  ? "flex h-9 w-9 items-center justify-center rounded-full border text-xs font-extrabold transition-colors"
                  : "flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-line-strong text-xs font-extrabold text-foreground-mute transition-colors"
              }
              style={isOn ? { backgroundColor: ROSTER_FILL[color], borderColor: ROSTER_FILL[color], color: color === "defense" ? "#F2B705" : "#fff" } : undefined}
            >
              {id.slice(1)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MODE_LABEL: Record<NewLineMode, string> = { auto: "Auto", same: "Same step", next: "Next step" };

/** The switches that change how drawing behaves: snap to the named spots, lock players in place, pick several lines, and where a new line lands in the step order. */
function DrawOptions({
  snap,
  locked,
  ghost,
  follow,
  showDefense,
  multi,
  lanes,
  timeline,
  mode,
  onLanes,
  onTimeline,
  onGhost,
  onFollow,
  onShowDefense,
  onSnap,
  onLock,
  onMulti,
  onMode,
  stacked,
}: {
  snap: boolean;
  locked: boolean;
  ghost: boolean;
  follow: boolean;
  showDefense: boolean;
  multi: boolean;
  lanes: boolean;
  timeline: boolean;
  mode: NewLineMode;
  onLanes: () => void;
  onTimeline: () => void;
  onGhost: () => void;
  onFollow: () => void;
  onShowDefense: () => void;
  onSnap: () => void;
  onLock: () => void;
  onMulti: () => void;
  onMode: (m: NewLineMode) => void;
  /** The rail copy: these wrap onto several lines instead of scrolling sideways, since the column is narrow but tall. */
  stacked?: boolean;
}) {
  const toggle = (on: boolean) =>
    `shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide transition-colors ${
      on ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-mute hover:text-foreground-dim"
    }`;
  return (
    <div className={`flex shrink-0 items-center gap-1.5 border-t border-line px-3 py-1.5 ${stacked ? "flex-wrap" : "overflow-x-auto"}`}>
      <button type="button" aria-pressed={snap} onClick={onSnap} className={toggle(snap)}>
        Snap to spots
      </button>
      <button type="button" aria-pressed={locked} onClick={onLock} className={toggle(locked)}>
        Lock players
      </button>
      <button type="button" aria-pressed={ghost} onClick={onGhost} className={toggle(ghost)}>
        Last step
      </button>
      <button type="button" aria-pressed={follow} onClick={onFollow} className={toggle(follow)}>
        Defenders follow
      </button>
      <button type="button" aria-pressed={!showDefense} onClick={onShowDefense} className={toggle(!showDefense)}>
        {showDefense ? "Hide defense" : "Show defense"}
      </button>
      <button type="button" aria-pressed={multi} onClick={onMulti} className={toggle(multi)}>
        Pick lines
      </button>
      <button type="button" aria-pressed={lanes} onClick={onLanes} className={toggle(lanes)}>
        Timing
      </button>
      <button type="button" aria-pressed={timeline} onClick={onTimeline} className={toggle(timeline)}>
        Full timeline
      </button>
      <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden />
      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-foreground-mute">New line</span>
      {(Object.keys(MODE_LABEL) as NewLineMode[]).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => onMode(m)} className={toggle(mode === m)}>
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

function PencilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20h4L19 9l-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  );
}
