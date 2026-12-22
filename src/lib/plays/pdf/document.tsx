/**
 * The printable playbook PDF — modeled on the varsity team's own "Lightning BLOB" book (a cover
 * page listing every play, then one page per play: a header bar, a bold title, a grid of numbered
 * court diagrams, a legend repeated at the bottom). No animation — a PDF is static by nature, same
 * as the reference document — but every diagram is a real, to-scale court built from the exact same
 * play data and geometry math as the live app and the HTML export, not a hand-drawn approximation.
 */
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { PlayDiagram, computeExportRegion } from "./court";
import { PLAYER_COLORS, DEFENSE_COLOR, BALL_COLOR } from "./colors";
import { groupPlaysBySection, type ExportSection } from "../export/groups";
import type { ExportData, ExportPlay } from "../export/types";
import { TEAM_PHILOSOPHY, type PhilosophyPillar } from "../philosophy";
import { DEFAULT_BOOK_OPTIONS, planPages, type BookOptions, type PagePlan } from "../export/book";
import { actionFrameIndex, clip } from "@/lib/gameday/sheet";

const NAVY = "#0d1b33";

const styles = StyleSheet.create({
  page: { padding: 36, fontFamily: "Helvetica", fontSize: 10, color: "#1c2333" },
  coverLogo: { width: 96, height: 96, marginBottom: 18 },
  coverTitle: { fontSize: 30, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1 },
  coverSubtitle: { fontSize: 13, color: "#55607a", marginTop: 4, marginBottom: 28 },
  coverListItem: { fontSize: 14, marginBottom: 7, color: "#1c2333" },
  coverListNum: { fontFamily: "Helvetica-Bold", color: NAVY },
  coverSectionLabel: { fontSize: 11, fontFamily: "Helvetica-Bold", color: "#55607a", letterSpacing: 1.5, marginTop: 12, marginBottom: 7 },
  coverSubsectionLabel: { fontSize: 9, fontFamily: "Helvetica-Bold", color: "#8891a3", letterSpacing: 1, marginTop: 6, marginBottom: 4 },
  coverColumns: { flexDirection: "row", gap: 28 },
  coverColumn: { flex: 1 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: "auto", paddingTop: 14, borderTop: "1 solid #d8dbe3" },
  legendSwatch: { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  legendSwatchText: { fontSize: 8, color: "#ffffff", fontFamily: "Helvetica-Bold" },
  legendLabel: { fontSize: 8, color: "#55607a" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottom: `2 solid ${NAVY}`, paddingBottom: 6, marginBottom: 14 },
  headerText: { fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 0.5 },
  playTitle: { fontSize: 20, fontFamily: "Helvetica-Bold", color: NAVY, textAlign: "center", marginBottom: 4 },
  playVs: { fontSize: 10, color: "#55607a", textAlign: "center", marginBottom: 4 },
  playAbout: { fontSize: 9, color: "#3a4256", textAlign: "center", marginBottom: 14, lineHeight: 1.4, paddingHorizontal: 24 },
  // 3 columns of 2 rows (6 per page) instead of 2x2 (4 per page) — most plays in this library run
  // 5-7 frames, so the old 4-per-page cap meant a second, nearly-empty page just to show the last
  // 1-3 frames. width leaves more slack than an exact 3-way split of 100% (31.8*3 = 95.4%) since
  // `gap` reserves real point space between columns on top of each cell's own percentage width —
  // too tight a percentage here causes an unwanted wrap to a 2nd row of only 2 cells.
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "31.8%", border: "1 solid #d8dbe3", borderRadius: 4, padding: 6 },
  cellCaption: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 3 },
  cellNum: { width: 14, height: 14, borderRadius: 7, backgroundColor: NAVY, color: "#fff", fontSize: 8, fontFamily: "Helvetica-Bold", textAlign: "center" },
  cellNote: { fontSize: 7.5, color: "#3a4256", marginTop: 3, lineHeight: 1.3 },
  keysBox: { marginTop: 14, padding: 10, backgroundColor: "#f2f4f8", borderRadius: 4 },
  keysTitle: { fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY, marginBottom: 5, letterSpacing: 0.5 },
  keyLine: { fontSize: 8.5, color: "#3a4256", marginBottom: 3, lineHeight: 1.3 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36 },
  // Two-per-page and call-sheet pages fill the sheet, so they reserve room for the legend instead of sharing it.
  tightPage: { paddingTop: 36, paddingHorizontal: 36, paddingBottom: 74, fontFamily: "Helvetica", fontSize: 10, color: "#1c2333" },
  slot: { height: 308, marginBottom: 8, paddingBottom: 8, borderBottom: "1 solid #d8dbe3" },
  slotTitleRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 2 },
  slotTitle: { fontSize: 14, fontFamily: "Helvetica-Bold", color: NAVY },
  slotMeta: { flex: 1, fontSize: 8, color: "#55607a" },
  slotAbout: { fontSize: 8, color: "#3a4256", lineHeight: 1.3, marginBottom: 5 },
  slotGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  slotCell: { width: "23.6%", border: "1 solid #d8dbe3", borderRadius: 3, padding: 4 },
  slotNote: { fontSize: 6.5, color: "#3a4256", marginTop: 2, lineHeight: 1.25 },
  slotKeys: { marginTop: 5, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slotKey: { fontSize: 7, color: "#3a4256", lineHeight: 1.25, width: "31%" },
  sheetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sheetCard: { width: "31.8%", border: "1 solid #d8dbe3", borderRadius: 3, padding: 5 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 2 },
  sheetNum: { width: 14, height: 14, borderRadius: 7, backgroundColor: NAVY, color: "#fff", fontSize: 7.5, fontFamily: "Helvetica-Bold", textAlign: "center", paddingTop: 3 },
  sheetName: { flex: 1, fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY },
  sheetMeta: { fontSize: 6.5, color: "#8891a3", marginTop: 1 },
  sheetKey: { fontSize: 7, color: "#3a4256", marginTop: 2, lineHeight: 1.25 },
});

function Legend() {
  return (
    <View style={styles.legendRow} fixed>
      {(["O1", "O2", "O3", "O4", "O5"] as const).map((id) => (
        <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <View style={[styles.legendSwatch, { backgroundColor: PLAYER_COLORS[id] }]}>
            <Text style={styles.legendSwatchText}>{id.slice(1)}</Text>
          </View>
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
        <View style={[styles.legendSwatch, { backgroundColor: DEFENSE_COLOR }]}>
          <Text style={styles.legendSwatchText}>X</Text>
        </View>
        <Text style={styles.legendLabel}>Defense</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
        <View style={[styles.legendSwatch, { backgroundColor: BALL_COLOR, borderRadius: 8 }]} />
        <Text style={styles.legendLabel}>Ball</Text>
      </View>
      <Text style={styles.legendLabel}>— Cut/move    - - Pass    + Screen    H Handoff    ... Shot</Text>
    </View>
  );
}

type CoverRow =
  | { kind: "section"; key: string; label: string }
  | { kind: "subsection"; key: string; label: string }
  | { kind: "play"; key: string; num: number; name: string };

/** One per subgroup — its own subsection header (if shown) glued to its own plays, so a column
 * break never falls between a header and some, but not all, of its plays. The section label is
 * tracked separately rather than baked into the first subgroup's rows, since which chunk ends up
 * "first in a column" for a given section depends on how the split comes out — a section whose
 * subgroups land in two different columns needs its own label repeated at the top of each. */
type CoverChunk = { sectionLabel: string; rows: CoverRow[] };

function buildCoverChunks(groups: ExportSection<ExportPlay>[]): CoverChunk[] {
  const chunks: CoverChunk[] = [];
  let nextNum = 1;
  groups.forEach((g) => {
    g.subgroups.forEach((sg) => {
      const rows: CoverRow[] = [];
      if (g.showSubLabels) rows.push({ kind: "subsection", key: `sub-${g.label}-${sg.label}`, label: sg.label });
      sg.plays.forEach((p) => rows.push({ kind: "play", key: p.id, num: nextNum++, name: p.name }));
      chunks.push({ sectionLabel: g.label, rows });
    });
  });
  return chunks;
}

/** Assembles one column's chunks into display rows, inserting a section header whenever a chunk's
 * section differs from whatever immediately precedes it IN THIS COLUMN — so a section split across
 * both columns gets its label repeated at the top of the second one instead of starting there with
 * a bare subsection header and no section context above it. */
function assembleColumn(chunks: CoverChunk[]): CoverRow[] {
  const rows: CoverRow[] = [];
  let lastSection: string | null = null;
  chunks.forEach((chunk, i) => {
    if (chunk.sectionLabel !== lastSection) {
      rows.push({ kind: "section", key: `s-${chunk.sectionLabel}-${i}`, label: chunk.sectionLabel });
      lastSection = chunk.sectionLabel;
    }
    rows.push(...chunk.rows);
  });
  return rows;
}

function CoverRowText({ row }: { row: CoverRow }) {
  if (row.kind === "section") return <Text style={styles.coverSectionLabel}>{row.label.toUpperCase()}</Text>;
  if (row.kind === "subsection") return <Text style={styles.coverSubsectionLabel}>{row.label.toUpperCase()}</Text>;
  return (
    <Text style={styles.coverListItem}>
      <Text style={styles.coverListNum}>{row.num}. </Text>
      {row.name}
    </Text>
  );
}

// Above this many rows, a single centered column runs past one page's height and react-pdf splits
// it awkwardly across two — each half re-centered in whatever space it has, leaving a big gap under
// a short first page and the legend looking like it's floating on its own. Two columns keep it on
// one page instead.
const COVER_COLUMN_THRESHOLD = 12;

function CoverPage({ data, groups }: { data: ExportData; groups: ExportSection<ExportPlay>[] }) {
  const chunks = buildCoverChunks(groups);
  const totalRows = chunks.reduce((n, c) => n + c.rows.length, 0) + new Set(chunks.map((c) => c.sectionLabel)).size;
  const useColumns = totalRows > COVER_COLUMN_THRESHOLD;

  // Greedily hands each chunk, in document order, to whichever column currently holds less —
  // keeps every chunk whole while balancing the two columns for any mix of chunk sizes. A
  // "fill column one until it crosses the halfway mark" rule looks equivalent but isn't: with
  // only two chunks close to half each, column one's running total can stay just under half
  // even after taking the first chunk, so it greedily swallows the second one too and leaves
  // column two empty.
  const chunks1: CoverChunk[] = [];
  const chunks2: CoverChunk[] = [];
  if (useColumns) {
    let fill1 = 0;
    let fill2 = 0;
    for (const chunk of chunks) {
      if (fill1 <= fill2) {
        chunks1.push(chunk);
        fill1 += chunk.rows.length;
      } else {
        chunks2.push(chunk);
        fill2 += chunk.rows.length;
      }
    }
  }
  const columns = useColumns ? [assembleColumn(chunks1), assembleColumn(chunks2)] : [assembleColumn(chunks)];

  return (
    <Page size="LETTER" style={styles.page}>
      <View style={useColumns ? { flex: 1 } : { flex: 1, justifyContent: "center" }}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- this is @react-pdf/renderer's Image (a PDF primitive), not an HTML <img>; it has no alt prop */}
        <Image src={data.team.logoDataUri} style={styles.coverLogo} />
        <Text style={styles.coverTitle}>{data.team.name.toUpperCase()}</Text>
        <Text style={styles.coverSubtitle}>{data.team.subtitle} — Playbook</Text>
        {useColumns ? (
          <View style={styles.coverColumns}>
            {columns.map((col, i) => (
              <View key={i} style={styles.coverColumn}>
                {col.map((row) => (
                  <CoverRowText key={row.key} row={row} />
                ))}
              </View>
            ))}
          </View>
        ) : (
          <View>
            {columns[0].map((row) => (
              <CoverRowText key={row.key} row={row} />
            ))}
          </View>
        )}
      </View>
      <Text style={{ fontSize: 8, color: "#8891a3", textAlign: "center" }}>
        Generated {new Date(data.generatedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
      </Text>
      <Legend />
    </Page>
  );
}

function PhilosophyPage({ team, pillars }: { team: ExportData["team"]; pillars: PhilosophyPillar[] }) {
  return (
    <Page size="LETTER" style={styles.page}>
      <View style={styles.header}>
        <Text style={styles.headerText}>{team.name.toUpperCase()} · TEAM PHILOSOPHY</Text>
        <Text style={styles.headerText}>Before the Plays</Text>
      </View>
      <Text style={styles.playTitle}>Team Philosophy</Text>
      <Text style={styles.playAbout}>The standing rules every play in this book runs inside of.</Text>
      {pillars.map((pillar) => (
        <View key={pillar.title} style={styles.keysBox}>
          <Text style={styles.keysTitle}>{pillar.title.toUpperCase()}</Text>
          {pillar.points.map((pt, i) => (
            <Text key={i} style={styles.keyLine}>
              {"•"} {pt}
            </Text>
          ))}
        </View>
      ))}
      <View style={styles.footer} fixed>
        <Legend />
      </View>
    </Page>
  );
}

const DIAGRAM_HEIGHT = 108;
const SLOT_DIAGRAM_HEIGHT = 66;
const SHEET_DIAGRAM_HEIGHT = 84;

type PlayRef = { play: ExportPlay; number: number; sectionLabel: string };

function PlayPage({ team, entry, plan, options }: { team: ExportData["team"]; entry: PlayRef; plan: Extract<PagePlan, { kind: "play" }>; options: BookOptions }) {
  const { play, number, sectionLabel } = entry;
  const region = computeExportRegion(play.frames);
  const frames = play.frames.slice(plan.from, plan.to);

  return (
    <Page size="LETTER" style={styles.page}>
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {team.name.toUpperCase()} · {sectionLabel.toUpperCase()}
        </Text>
        <Text style={styles.headerText}>
          Play {number}: {play.name.toUpperCase()}
          {plan.parts > 1 ? ` (${plan.part}/${plan.parts})` : ""}
        </Text>
      </View>
      {plan.part === 1 && (
        <>
          <Text style={styles.playTitle}>
            {play.categoryLabel}: &#8220;{play.name}&#8221;
          </Text>
          <Text style={styles.playVs}>{play.vs}</Text>
          {options.about && <Text style={styles.playAbout}>{play.about}</Text>}
        </>
      )}
      <View style={styles.grid}>
        {frames.map((frame, i) => {
          const stepNum = plan.from + i;
          return (
            <View key={stepNum} style={styles.cell} wrap={false}>
              <View style={styles.cellCaption}>
                <Text style={styles.cellNum}>{stepNum === 0 ? "•" : stepNum}</Text>
                <Text style={{ fontSize: 7.5, fontFamily: "Helvetica-Bold", color: NAVY }}>{stepNum === 0 ? "SET" : `STEP ${stepNum}`}</Text>
              </View>
              <PlayDiagram frame={frame} region={region} height={DIAGRAM_HEIGHT} />
              {options.notes && <Text style={styles.cellNote}>{frame.note}</Text>}
            </View>
          );
        })}
      </View>
      {options.keys && plan.part === plan.parts && play.keys.length > 0 && (
        <View style={styles.keysBox}>
          <Text style={styles.keysTitle}>COACHING POINTS</Text>
          {play.keys.map((k, i) => (
            <Text key={i} style={styles.keyLine}>
              {"•"} {k}
            </Text>
          ))}
        </View>
      )}
      <View style={styles.footer} fixed>
        <Legend />
      </View>
    </Page>
  );
}

function PlaySlot({ entry, options }: { entry: PlayRef; options: BookOptions }) {
  const { play, number } = entry;
  const region = computeExportRegion(play.frames);
  return (
    <View style={styles.slot} wrap={false}>
      <View style={styles.slotTitleRow}>
        <Text style={styles.slotTitle}>
          {number}. {play.name}
        </Text>
        <Text style={styles.slotMeta}>
          {play.categoryLabel.toUpperCase()} · {play.vs}
        </Text>
      </View>
      {options.about && play.about ? <Text style={styles.slotAbout}>{clip(play.about, 170)}</Text> : null}
      <View style={styles.slotGrid}>
        {play.frames.map((frame, i) => (
          <View key={i} style={styles.slotCell} wrap={false}>
            <View style={styles.cellCaption}>
              <Text style={styles.cellNum}>{i === 0 ? "•" : i}</Text>
              <Text style={{ fontSize: 7, fontFamily: "Helvetica-Bold", color: NAVY }}>{i === 0 ? "SET" : `STEP ${i}`}</Text>
            </View>
            <PlayDiagram frame={frame} region={region} height={SLOT_DIAGRAM_HEIGHT} />
            {options.notes && frame.note ? <Text style={styles.slotNote}>{clip(frame.note, 64)}</Text> : null}
          </View>
        ))}
      </View>
      {options.keys && play.keys.length > 0 && (
        <View style={styles.slotKeys}>
          {play.keys.slice(0, 3).map((k, i) => (
            <Text key={i} style={styles.slotKey}>
              {"•"} {clip(k, 96)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function PairPage({ team, refs, options }: { team: ExportData["team"]; refs: PlayRef[]; options: BookOptions }) {
  const labels = [...new Set(refs.map((r) => r.sectionLabel))].join(" / ");
  return (
    <Page size="LETTER" style={styles.tightPage}>
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {team.name.toUpperCase()} · {labels.toUpperCase()}
        </Text>
        <Text style={styles.headerText}>{refs.length > 1 ? `Plays ${refs[0].number}–${refs[1].number}` : `Play ${refs[0].number}`}</Text>
      </View>
      {refs.map((r) => (
        <PlaySlot key={r.play.id} entry={r} options={options} />
      ))}
      <View style={styles.footer} fixed>
        <Legend />
      </View>
    </Page>
  );
}

function SheetPage({ team, refs, options }: { team: ExportData["team"]; refs: PlayRef[]; options: BookOptions }) {
  return (
    <Page size="LETTER" style={styles.tightPage}>
      <View style={styles.header}>
        <Text style={styles.headerText}>{team.name.toUpperCase()} · CALL SHEET</Text>
        <Text style={styles.headerText}>{refs.length > 1 ? `Plays ${refs[0].number}–${refs[refs.length - 1].number}` : `Play ${refs[0].number}`}</Text>
      </View>
      <View style={styles.sheetGrid}>
        {refs.map(({ play, number }) => {
          const idx = actionFrameIndex(play.frames);
          const frame = play.frames[idx];
          return (
            <View key={play.id} style={styles.sheetCard} wrap={false}>
              <View style={styles.sheetHead}>
                <Text style={styles.sheetNum}>{number}</Text>
                <Text style={styles.sheetName}>{play.name}</Text>
              </View>
              <PlayDiagram frame={frame} region={computeExportRegion([frame])} height={SHEET_DIAGRAM_HEIGHT} />
              <Text style={styles.sheetMeta}>
                {play.categoryLabel.toUpperCase()}
                {play.frames.length > 1 ? `  ·  STEP ${idx + 1} OF ${play.frames.length}` : ""}
              </Text>
              {options.keys && play.keys[0] ? <Text style={styles.sheetKey}>{"• "}{clip(play.keys[0], 64)}</Text> : null}
            </View>
          );
        })}
      </View>
      <View style={styles.footer} fixed>
        <Legend />
      </View>
    </Page>
  );
}

export function PlaybookPdfDocument({ data }: { data: ExportData }) {
  const options = data.options ?? DEFAULT_BOOK_OPTIONS;
  const groups = groupPlaysBySection(data.plays);
  const ordered: PlayRef[] = groups.flatMap((g) => g.subgroups.flatMap((sg) => sg.plays.map((play) => ({ play, sectionLabel: g.label })))).map((r, i) => ({ ...r, number: i + 1 }));
  const pages = planPages(ordered.map((r) => r.play.frames.length), { ...options, philosophy: options.philosophy && data.philosophy !== null });
  return (
    <Document title={`${data.team.name} Playbook`} author={data.team.name}>
      {pages.map((pg, i) => {
        switch (pg.kind) {
          case "cover":
            return <CoverPage key={i} data={data} groups={groups} />;
          case "philosophy":
            return <PhilosophyPage key={i} team={data.team} pillars={data.philosophy ?? TEAM_PHILOSOPHY} />;
          case "play":
            return <PlayPage key={i} team={data.team} entry={ordered[pg.play]} plan={pg} options={options} />;
          case "pair":
            return <PairPage key={i} team={data.team} refs={pg.plays.map((n) => ordered[n])} options={options} />;
          case "sheet":
            return <SheetPage key={i} team={data.team} refs={pg.plays.map((n) => ordered[n])} options={options} />;
        }
      })}
    </Document>
  );
}
