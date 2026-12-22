"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { StaticFrame } from "@/components/plays/play-thumbnail";
import { computeSheetRegion } from "@/lib/plays/bounds";
import { PLAY_CATEGORY_LABEL, type LibraryPlay } from "@/lib/plays/library";
import { actionFrameIndex } from "@/lib/gameday/sheet";
import { groupPlaysBySection } from "@/lib/plays/export/groups";
import { planPages, type BookOptions, type PagePlan } from "@/lib/plays/export/book";

/** The page is laid out at the PDF's own size in points, then scaled down to fit — so what you see here breaks across pages exactly where the PDF does. */
const PAGE_W = 612;
const PAGE_H = 792;
const NAVY = "#0d1b33";
const RULE = "#d8dbe3";
const MUTE = "#55607a";

export type PreviewPlay = Pick<LibraryPlay, "id" | "name" | "category" | "vs" | "about" | "keys" | "frames">;
type Entry = { play: PreviewPlay; number: number; section: string };

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/[,;:.\- ]+$/, "")}…`;
}

function Court({ frame, frames, w, h }: { frame: PreviewPlay["frames"][number]; frames: PreviewPlay["frames"]; w: number; h: number }) {
  return (
    <div style={{ width: w, height: h, position: "relative", overflow: "hidden" }}>
      <StaticFrame frame={frame} region={computeSheetRegion(frames)} />
    </div>
  );
}

function Header({ left, right }: { left: string; right: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: `2px solid ${NAVY}`, paddingBottom: 6, marginBottom: 14, fontSize: 9, fontWeight: 700, color: NAVY, letterSpacing: 0.5 }}>
      <span>{left.toUpperCase()}</span>
      <span>{right.toUpperCase()}</span>
    </div>
  );
}

function StepBadge({ n, small }: { n: number; small?: boolean }) {
  const d = small ? 12 : 14;
  return (
    <span style={{ width: d, height: d, borderRadius: d, background: NAVY, color: "#fff", fontSize: small ? 7 : 8, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {n === 0 ? "•" : n}
    </span>
  );
}

function CoverPage({ team, entries }: { team: string; entries: Entry[] }) {
  const sections = [...new Set(entries.map((e) => e.section))];
  return (
    <div style={{ padding: 36 }}>
      <div style={{ width: 96, height: 96, borderRadius: 48, background: NAVY, marginBottom: 18 }} />
      <div style={{ fontSize: 30, fontWeight: 700, color: NAVY, letterSpacing: 1 }}>{team.toUpperCase()}</div>
      <div style={{ fontSize: 13, color: MUTE, marginTop: 4, marginBottom: 24 }}>Playbook</div>
      <div style={{ columnCount: entries.length > 12 ? 2 : 1, columnGap: 28 }}>
        {sections.map((s) => (
          <div key={s} style={{ breakInside: "avoid-column" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: MUTE, letterSpacing: 1.5, margin: "12px 0 7px" }}>{s.toUpperCase()}</div>
            {entries.filter((e) => e.section === s).map((e) => (
              <div key={e.play.id} style={{ fontSize: 14, marginBottom: 7, color: "#1c2333" }}>
                <b style={{ color: NAVY }}>{e.number}. </b>
                {e.play.name}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function PhilosophyPage({ team }: { team: string }) {
  return (
    <div style={{ padding: 36 }}>
      <Header left={`${team} · Team Philosophy`} right="Before the Plays" />
      <div style={{ fontSize: 20, fontWeight: 700, color: NAVY, textAlign: "center", marginBottom: 14 }}>Team Philosophy</div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ background: "#f2f4f8", borderRadius: 4, padding: 10, marginBottom: 12 }}>
          <div style={{ height: 8, width: 120, background: NAVY, opacity: 0.7, borderRadius: 2, marginBottom: 8 }} />
          {[0, 1, 2].map((k) => (
            <div key={k} style={{ height: 6, width: `${86 - k * 14}%`, background: "#c3c9d6", borderRadius: 2, marginBottom: 5 }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function FullPage({ team, entry, plan, o }: { team: string; entry: Entry; plan: Extract<PagePlan, { kind: "play" }>; o: BookOptions }) {
  const { play } = entry;
  return (
    <div style={{ padding: 36 }}>
      <Header left={`${team} · ${entry.section}`} right={`Play ${entry.number}: ${play.name}${plan.parts > 1 ? ` (${plan.part}/${plan.parts})` : ""}`} />
      {plan.part === 1 && (
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: NAVY, marginBottom: 4 }}>
            {PLAY_CATEGORY_LABEL[play.category]}: “{play.name}”
          </div>
          <div style={{ fontSize: 10, color: MUTE, marginBottom: 4 }}>{play.vs}</div>
          {o.about && <div style={{ fontSize: 9, color: "#3a4256", lineHeight: 1.4, padding: "0 24px", marginBottom: 14 }}>{play.about}</div>}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        {play.frames.slice(plan.from, plan.to).map((f, i) => {
          const n = plan.from + i;
          return (
            <div key={n} style={{ border: `1px solid ${RULE}`, borderRadius: 4, padding: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3, fontSize: 7.5, fontWeight: 700, color: NAVY }}>
                <StepBadge n={n} />
                {n === 0 ? "SET" : `STEP ${n}`}
              </div>
              <Court frame={f} frames={play.frames} w={158} h={108} />
              {o.notes && <div style={{ fontSize: 7.5, color: "#3a4256", marginTop: 3, lineHeight: 1.3 }}>{f.note}</div>}
            </div>
          );
        })}
      </div>
      {o.keys && plan.part === plan.parts && play.keys.length > 0 && (
        <div style={{ marginTop: 14, padding: 10, background: "#f2f4f8", borderRadius: 4 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: NAVY, marginBottom: 5, letterSpacing: 0.5 }}>COACHING POINTS</div>
          {play.keys.map((k, i) => (
            <div key={i} style={{ fontSize: 8.5, color: "#3a4256", marginBottom: 3, lineHeight: 1.3 }}>• {k}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function PairPage({ team, entries, o }: { team: string; entries: Entry[]; o: BookOptions }) {
  const labels = [...new Set(entries.map((e) => e.section))].join(" / ");
  return (
    <div style={{ padding: "36px 36px 0" }}>
      <Header left={`${team} · ${labels}`} right={entries.length > 1 ? `Plays ${entries[0].number}–${entries[1].number}` : `Play ${entries[0].number}`} />
      {entries.map(({ play, number }) => (
        <div key={play.id} style={{ height: 308, marginBottom: 8, paddingBottom: 8, borderBottom: `1px solid ${RULE}`, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>
              {number}. {play.name}
            </span>
            <span style={{ flex: 1, fontSize: 8, color: MUTE }}>
              {PLAY_CATEGORY_LABEL[play.category].toUpperCase()} · {play.vs}
            </span>
          </div>
          {o.about && play.about ? <div style={{ fontSize: 8, color: "#3a4256", lineHeight: 1.3, marginBottom: 5 }}>{clip(play.about, 170)}</div> : null}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {play.frames.map((f, i) => (
              <div key={i} style={{ border: `1px solid ${RULE}`, borderRadius: 3, padding: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3, fontSize: 7, fontWeight: 700, color: NAVY }}>
                  <StepBadge n={i} small />
                  {i === 0 ? "SET" : `STEP ${i}`}
                </div>
                <Court frame={f} frames={play.frames} w={112} h={66} />
                {o.notes && f.note ? <div style={{ fontSize: 6.5, color: "#3a4256", marginTop: 2, lineHeight: 1.25 }}>{clip(f.note, 64)}</div> : null}
              </div>
            ))}
          </div>
          {o.keys && play.keys.length > 0 && (
            <div style={{ marginTop: 5, display: "flex", flexWrap: "wrap", gap: 8 }}>
              {play.keys.slice(0, 3).map((k, i) => (
                <div key={i} style={{ fontSize: 7, color: "#3a4256", lineHeight: 1.25, width: "31%" }}>• {clip(k, 96)}</div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function SheetPage({ team, entries, o }: { team: string; entries: Entry[]; o: BookOptions }) {
  return (
    <div style={{ padding: "36px 36px 0" }}>
      <Header left={`${team} · Call sheet`} right={entries.length > 1 ? `Plays ${entries[0].number}–${entries[entries.length - 1].number}` : `Play ${entries[0].number}`} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {entries.map(({ play, number }) => {
          const idx = actionFrameIndex(play.frames);
          return (
            <div key={play.id} style={{ border: `1px solid ${RULE}`, borderRadius: 3, padding: 5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                <StepBadge n={number} />
                <span style={{ flex: 1, fontSize: 9, fontWeight: 700, color: NAVY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{play.name}</span>
              </div>
              <Court frame={play.frames[idx]} frames={[play.frames[idx]]} w={170} h={84} />
              <div style={{ fontSize: 6.5, color: "#8891a3", marginTop: 1 }}>
                {PLAY_CATEGORY_LABEL[play.category].toUpperCase()}
                {play.frames.length > 1 ? `  ·  STEP ${idx + 1} OF ${play.frames.length}` : ""}
              </div>
              {o.keys && play.keys[0] ? <div style={{ fontSize: 7, color: "#3a4256", marginTop: 2, lineHeight: 1.25 }}>• {clip(play.keys[0], 64)}</div> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div style={{ position: "absolute", left: 36, right: 36, bottom: 24, display: "flex", alignItems: "center", gap: 10, borderTop: `1px solid ${RULE}`, paddingTop: 10, fontSize: 8, color: MUTE }}>
      {["#dc2626", "#2563eb", "#16a34a", "#ea8a0c", "#7c3aed"].map((c, i) => (
        <span key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c, color: "#fff", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
      ))}
      <span>Defense · Ball — Cut/move - - Pass + Screen H Handoff ... Shot</span>
    </div>
  );
}

function PageBody({ page, entries, team, o }: { page: PagePlan; entries: Entry[]; team: string; o: BookOptions }) {
  switch (page.kind) {
    case "cover":
      return <CoverPage team={team} entries={entries} />;
    case "philosophy":
      return <PhilosophyPage team={team} />;
    case "play":
      return <FullPage team={team} entry={entries[page.play]} plan={page} o={o} />;
    case "pair":
      return <PairPage team={team} entries={page.plays.map((n) => entries[n])} o={o} />;
    case "sheet":
      return <SheetPage team={team} entries={page.plays.map((n) => entries[n])} o={o} />;
  }
}

/** One sheet of paper, scaled to whatever width it is given. */
function Paper({ width, children, lazy = true }: { width: number; children: ReactNode; lazy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(!lazy);
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: "300px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  const scale = width / PAGE_W;
  const outer: CSSProperties = { width, height: PAGE_H * scale, position: "relative", background: "#fff", overflow: "hidden", borderRadius: 3, boxShadow: "0 1px 4px rgba(0,0,0,0.25)" };
  return (
    <div ref={ref} style={outer}>
      {seen && (
        <div style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})`, transformOrigin: "top left", position: "absolute", left: 0, top: 0, color: "#1c2333", fontFamily: "Helvetica, Arial, sans-serif" }}>
          {children}
        </div>
      )}
    </div>
  );
}

const pageName = (p: PagePlan, entries: Entry[]) => {
  switch (p.kind) {
    case "cover": return "Cover";
    case "philosophy": return "Philosophy";
    case "play": return entries[p.play].play.name;
    case "pair": return p.plays.map((n) => entries[n].play.name).join(" + ");
    case "sheet": return `Plays ${p.plays[0] + 1}–${p.plays[p.plays.length - 1] + 1}`;
  }
};

/** The printed book, page by page, before anything is built. */
export function BookPreview({ plays, options, teamName }: { plays: PreviewPlay[]; options: BookOptions; teamName: string }) {
  const grouped = groupPlaysBySection(plays);
  const entries: Entry[] = grouped.flatMap((g) => g.subgroups.flatMap((sg) => sg.plays.map((play) => ({ play, section: g.label })))).map((e, i) => ({ ...e, number: i + 1 }));
  const pages = planPages(entries.map((e) => e.play.frames.length), options);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : Math.min(pages.length - 1, i + 1)));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pages.length]);

  if (!pages.length) return <p className="text-xs text-foreground-mute">Pick a play to see the pages.</p>;
  const openPage = open === null ? null : pages[Math.min(open, pages.length - 1)];

  return (
    <div className="space-y-2">
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {pages.map((p, i) => (
          <button key={i} type="button" onClick={() => setOpen(i)} className="shrink-0 snap-start text-left" aria-label={`Open page ${i + 1}: ${pageName(p, entries)}`}>
            <Paper width={150} lazy={i >= 4}>
              <PageBody page={p} entries={entries} team={teamName} o={options} />
              {p.kind !== "cover" && p.kind !== "philosophy" && <Legend />}
            </Paper>
            <span className="mt-1 block w-[150px] truncate text-[10px] font-bold text-foreground-mute">
              {i + 1} · {pageName(p, entries)}
            </span>
          </button>
        ))}
      </div>

      {openPage && open !== null && (
        <div className="fixed inset-0 z-50 flex flex-col items-center bg-black/70 p-4" role="dialog" aria-label="Page preview" onClick={() => setOpen(null)}>
          <div className="flex w-full max-w-[560px] items-center justify-between pb-2 text-white" onClick={(e) => e.stopPropagation()}>
            <button type="button" disabled={open === 0} onClick={() => setOpen(open - 1)} className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-30">
              Back
            </button>
            <span className="text-xs font-bold">
              Page {open + 1} of {pages.length}
            </span>
            <button type="button" disabled={open >= pages.length - 1} onClick={() => setOpen(open + 1)} className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-30">
              Next
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <Paper width={Math.min(560, typeof window === "undefined" ? 560 : window.innerWidth - 32)} lazy={false}>
              <PageBody page={openPage} entries={entries} team={teamName} o={options} />
              {openPage.kind !== "cover" && openPage.kind !== "philosophy" && <Legend />}
            </Paper>
          </div>
          <button type="button" onClick={() => setOpen(null)} className="mt-3 rounded-full bg-white px-5 py-2 text-sm font-bold text-black">
            Close
          </button>
        </div>
      )}
    </div>
  );
}
