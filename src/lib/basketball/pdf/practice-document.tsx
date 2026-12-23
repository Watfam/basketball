/**
 * The printable practice plan — the sheet a coach carries onto the floor. One glance up top (the day,
 * the clock, the two focus lines, the colour bar of how the time is spent), then the drill table with a
 * clock time on every line, then who is on which team.
 */
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  CATEGORY_BY_KEY,
  DEFAULT_TEAM_NAMES,
  categoryTotals,
  clockStarts,
  effectiveCategory,
  endClock,
  shapeSegments,
  tagGroups,
  totalMinutes,
  type PracticeBlock,
  type PracticeMeta,
} from "../practice";
import { formatGameDate } from "@/lib/scouting/report";
import { PlayDiagram } from "@/lib/plays/pdf/court";
import { computeContentBounds, HALF_COURT_REGION } from "@/lib/plays/bounds";
import type { Frame } from "@/lib/plays/types";

const NAVY = "#002147";
const GOLD = "#efc66e";
const INK = "#1c2333";
const MUTE = "#5b6578";
const PANEL = "#f1f3f8";
const RULE = "#d8dce6";

export type PracticeDocData = {
  teamName: string;
  teamSubtitle: string;
  logoDataUri: string;
  title: string;
  practiceDate: string | null;
  focusLabels: string[];
  blocks: PracticeBlock[];
  meta: PracticeMeta;
  /** The drills and diagrams a block points at, by id. */
  diagrams?: Record<string, { frames: Frame[]; court: "half" | "full"; keys: string[] }>;
  generatedAt: string;
};

/** Helvetica in a PDF covers Latin-1 plus the common punctuation block; anything else would print as junk. */
function pdfText(s: string): string {
  return s.replace(/[^ -ÿ‐-•…€]/g, "");
}

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 46, paddingHorizontal: 36, fontFamily: "Helvetica", fontSize: 10, color: INK },
  band: { backgroundColor: NAVY, marginTop: -36, marginHorizontal: -36, paddingHorizontal: 36, paddingTop: 28, paddingBottom: 18, flexDirection: "row", alignItems: "center", gap: 14 },
  stripe: { height: 5, backgroundColor: GOLD, marginHorizontal: -36 },
  logo: { width: 52, height: 52 },
  eyebrow: { fontSize: 9, fontFamily: "Helvetica-Bold", color: GOLD, letterSpacing: 2.5 },
  title: { fontSize: 24, fontFamily: "Helvetica-Bold", color: "#ffffff", marginTop: 3 },
  sub: { fontSize: 10, color: "#c9d3e6", marginTop: 4 },
  tiles: { flexDirection: "row", gap: 8, marginTop: 14 },
  tile: { flex: 1, backgroundColor: PANEL, paddingVertical: 7, paddingHorizontal: 9, borderLeft: `3 solid ${GOLD}` },
  tileLabel: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: MUTE, letterSpacing: 1.5 },
  tileValue: { fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY, marginTop: 2, lineHeight: 1.25 },
  h2: { fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 2, marginTop: 16, marginBottom: 7, paddingBottom: 4, borderBottom: `1.5 solid ${GOLD}` },
  bar: { flexDirection: "row", height: 14, borderRadius: 3 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  swatch: { width: 8, height: 8, borderRadius: 1.5 },
  legendText: { fontSize: 8.5, color: MUTE },
  th: { flexDirection: "row", paddingVertical: 4, paddingHorizontal: 6, backgroundColor: NAVY },
  thText: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#ffffff", letterSpacing: 1.2 },
  group: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: PANEL, paddingVertical: 4, paddingHorizontal: 6, marginTop: 5, borderBottom: `0.75 solid ${RULE}` },
  groupName: { flex: 1, fontSize: 9.5, fontFamily: "Helvetica-Bold", color: NAVY },
  groupMin: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: MUTE },
  row: { flexDirection: "row", paddingVertical: 5, paddingRight: 6, borderBottom: `0.5 solid ${RULE}` },
  cat: { width: 3, marginRight: 5 },
  cTime: { width: 52, fontSize: 9.5, fontFamily: "Helvetica-Bold", color: NAVY },
  cMin: { width: 28, fontSize: 9.5, color: MUTE },
  cDrill: { flex: 1, paddingRight: 8 },
  drill: { fontSize: 10.5, fontFamily: "Helvetica-Bold" },
  note: { fontSize: 9, color: MUTE, marginTop: 2, lineHeight: 1.3 },
  pics: { flexDirection: "row", gap: 6, marginTop: 5 },
  pic: { flex: 1, borderWidth: 0.5, borderColor: RULE },
  picStep: { fontSize: 6, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 0.5, paddingHorizontal: 3, paddingVertical: 2 },
  goal: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#1f7a4d", marginTop: 2 },
  splitRow: { flexDirection: "row", gap: 10, marginBottom: 8 },
  team: { flex: 1, backgroundColor: PANEL, padding: 8 },
  teamName: { fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1.2, marginBottom: 4 },
  player: { fontSize: 10, lineHeight: 1.5 },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTE },
});

export function PracticeDocument({ data }: { data: PracticeDocData }) {
  const { blocks, meta } = data;
  const minutes = totalMinutes(blocks);
  const clocks = clockStarts(blocks, meta.startTime);
  const end = endClock(blocks, meta.startTime);
  const segments = shapeSegments(blocks);
  const totals = categoryTotals(blocks);
  const tagged = tagGroups(blocks);
  const names = meta.teamNames ?? DEFAULT_TEAM_NAMES;

  const groupMinutes = new Map<number, number>();
  tagged.forEach(({ block, groupId }) => {
    if (!block.isSection) groupMinutes.set(groupId, (groupMinutes.get(groupId) ?? 0) + (block.minutes ?? 0));
  });

  const when = [
    data.practiceDate ? formatGameDate(data.practiceDate) : "",
    meta.startTime && end ? `${clocks.find(Boolean) ?? ""} – ${end}` : "",
    minutes ? `${minutes} minutes` : "",
  ].filter(Boolean);

  // Cumulative minutes stand in for the clock when no start time is set.
  const elapsedAt = blocks.map((_, i) => totalMinutes(blocks.slice(0, i)));

  const rows = blocks.map((b, i) => {
    if (b.isSection) {
      const cat = b.category ? CATEGORY_BY_KEY[b.category] : null;
      const nextDrill = blocks.slice(i + 1).findIndex((x) => !x.isSection && x.label.trim());
      return { b, i, kind: "group" as const, cat, nextDrill: nextDrill < 0 ? -1 : i + 1 + nextDrill };
    }
    const key = effectiveCategory(blocks, i);
    return { b, i, kind: "drill" as const, cat: key ? CATEGORY_BY_KEY[key] : null, nextDrill: -1 };
  });

  const diagramFor = (b: PracticeBlock) => {
    const d = b.diagramId ? data.diagrams?.[b.diagramId] : undefined;
    return d ? { frames: d.frames, keys: d.keys, region: d.court === "half" ? HALF_COURT_REGION : computeContentBounds(d.frames) } : null;
  };

  const drillRow = (r: (typeof rows)[number]) => (
    <View key={`d${r.i}`} style={styles.row} wrap={false}>
      <View style={[styles.cat, { backgroundColor: r.cat?.color ?? RULE }]} />
      <Text style={styles.cTime}>{clocks[r.i] ?? (minutes ? `+${elapsedAt[r.i]}m` : "")}</Text>
      <Text style={styles.cMin}>{r.b.minutes ? `${r.b.minutes}m` : ""}</Text>
      <View style={styles.cDrill}>
        <Text style={styles.drill}>{pdfText(r.b.label)}</Text>
        {r.b.notes ? <Text style={styles.note}>{pdfText(r.b.notes)}</Text> : null}
        {r.b.goal?.target ? <Text style={styles.goal}>{`Goal: ${r.b.goal.target}${r.b.goal.unit ? ` ${pdfText(r.b.goal.unit)}` : ""}`}</Text> : null}
        {diagramFor(r.b) ? (
          <View style={styles.pics}>
            {diagramFor(r.b)!.frames.slice(0, 3).map((f, k, all) => (
              <View key={k} style={styles.pic}>
                {all.length > 1 && <Text style={styles.picStep}>{k === 0 ? "SET" : `STEP ${k}`}</Text>}
                <PlayDiagram frame={f} region={diagramFor(r.b)!.region} height={96} />
              </View>
            ))}
          </View>
        ) : null}
        {diagramFor(r.b)?.keys.length ? <Text style={styles.note}>{pdfText(diagramFor(r.b)!.keys.join("  ·  "))}</Text> : null}
      </View>
    </View>
  );

  const groupBar = (r: (typeof rows)[number]) => {
    const gid = tagged[r.i].groupId;
    const total = groupMinutes.get(gid) ?? 0;
    return (
      <View style={styles.group}>
        <View style={[styles.swatch, { backgroundColor: r.cat?.color ?? RULE }]} />
        <Text style={styles.groupName}>{pdfText(r.b.label.trim() || "Group").toUpperCase()}</Text>
        {r.cat ? <Text style={styles.groupMin}>{r.cat.label}</Text> : null}
        {total > 0 ? <Text style={styles.groupMin}>{total} min</Text> : null}
      </View>
    );
  };

  const groupFirstDrill = new Map<number, number>();
  rows.forEach((r) => {
    if (r.kind === "group" && r.nextDrill >= 0) groupFirstDrill.set(r.i, r.nextDrill);
  });
  const consumed = new Set(groupFirstDrill.values());

  return (
    <Document title={`${data.title} — practice plan`} author={data.teamName}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.band}>
          {data.logoDataUri ? <Image src={data.logoDataUri} style={styles.logo} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>{pdfText(`${data.teamName} · PRACTICE PLAN`.toUpperCase())}</Text>
            <Text style={styles.title}>{pdfText(data.title)}</Text>
            {when.length > 0 ? <Text style={styles.sub}>{pdfText(when.join("   ·   "))}</Text> : null}
          </View>
        </View>
        <View style={styles.stripe} />

        {(meta.offenseFocus || meta.defenseFocus || data.focusLabels.length > 0) && (
          <View style={styles.tiles}>
            {meta.offenseFocus ? (
              <View style={styles.tile}>
                <Text style={styles.tileLabel}>OFFENSE FOCUS</Text>
                <Text style={styles.tileValue}>{pdfText(meta.offenseFocus)}</Text>
              </View>
            ) : null}
            {meta.defenseFocus ? (
              <View style={styles.tile}>
                <Text style={styles.tileLabel}>DEFENSE FOCUS</Text>
                <Text style={styles.tileValue}>{pdfText(meta.defenseFocus)}</Text>
              </View>
            ) : null}
            {data.focusLabels.length > 0 ? (
              <View style={styles.tile}>
                <Text style={styles.tileLabel}>TEAM FOCUS</Text>
                <Text style={styles.tileValue}>{pdfText(data.focusLabels.join(", "))}</Text>
              </View>
            ) : null}
          </View>
        )}

        {segments.length > 0 && (
          <View wrap={false}>
            <Text style={styles.h2}>SHAPE OF PRACTICE</Text>
            <View style={styles.bar}>
              {segments.map((s, i) => (
                <View key={i} style={{ flexGrow: s.minutes, flexBasis: 0, backgroundColor: s.category ? CATEGORY_BY_KEY[s.category].color : RULE }} />
              ))}
            </View>
            <View style={styles.legend}>
              {totals.map((t) => (
                <View key={t.category ?? "none"} style={styles.legendItem}>
                  <View style={[styles.swatch, { backgroundColor: t.category ? CATEGORY_BY_KEY[t.category].color : RULE }]} />
                  <Text style={styles.legendText}>{`${t.category ? CATEGORY_BY_KEY[t.category].label : "Uncategorized"} ${t.minutes}`}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Text style={styles.h2}>THE PLAN</Text>
        <View style={styles.th}>
          <Text style={[styles.thText, { width: 8 }]} />
          <Text style={[styles.thText, { width: 52 }]}>{meta.startTime ? "TIME" : "AT"}</Text>
          <Text style={[styles.thText, { width: 28 }]}>MIN</Text>
          <Text style={[styles.thText, { flex: 1 }]}>DRILL</Text>
        </View>
        {rows.map((r) => {
          if (r.kind === "group") {
            const first = groupFirstDrill.get(r.i);
            // The header travels with the first drill under it, so it is never left alone at the foot of a page.
            return first !== undefined ? (
              <View key={`g${r.i}`} wrap={false}>
                {groupBar(r)}
                {drillRow(rows[first])}
              </View>
            ) : (
              <View key={`g${r.i}`}>{groupBar(r)}</View>
            );
          }
          if (!r.b.label.trim() || consumed.has(r.i)) return null;
          return drillRow(r);
        })}

        {meta.splits && meta.splits.length > 0 && (
          <View>
            <Text style={styles.h2}>TEAMS</Text>
            {meta.splits.map((sp, i) => (
              <View key={sp.id} wrap={false}>
                {meta.splits!.length > 1 ? <Text style={[styles.legendText, { marginBottom: 3 }]}>{`Split ${i + 1}`}</Text> : null}
                <View style={styles.splitRow}>
                  {[
                    { name: names[0], players: sp.teamA },
                    { name: names[1], players: sp.teamB },
                  ].map((t) => (
                    <View key={t.name} style={styles.team}>
                      <Text style={styles.teamName}>{pdfText(t.name.toUpperCase())}</Text>
                      {t.players.map((p) => (
                        <Text key={p} style={styles.player}>{pdfText(p)}</Text>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>{pdfText(`${data.teamName} — ${data.teamSubtitle}`)}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
