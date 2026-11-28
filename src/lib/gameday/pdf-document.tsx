/**
 * The game-day sheet: one Letter page for the bench. The plays we plan to run (the busiest step of
 * each, with its coaching keys) and, when a scouting note is chosen, the opponent's numbered keys
 * and the few players worth knowing before tip. Same court renderer and house styles as the
 * playbook and scouting PDFs.
 */
/* eslint-disable jsx-a11y/alt-text -- react-pdf Image has no alt prop */
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { PlayDiagram, computeExportRegion } from "@/lib/plays/pdf/court";
import type { ExportPlay } from "@/lib/plays/export/types";
import { formatGameDate, sectionLines, type ScoutDoc } from "@/lib/scouting/report";
import { actionFrameIndex, clip, keyPlayers } from "./sheet";

const NAVY = "#002147";
const GOLD = "#efc66e";
const INK = "#1c2333";
const FAINT = "#8891a3";
const RULE = "#d8dce6";

export type GamedayData = {
  teamName: string;
  teamSubtitle: string;
  logoDataUri: string;
  plays: ExportPlay[];
  /** Null when the sheet is plays-only. */
  opponent: { name: string; doc: ScoutDoc } | null;
};

/** Helvetica in a PDF covers Latin-1 plus the common punctuation block; anything else would print as junk. */
function pdfText(s: string): string {
  return s.replace(/[^ -ÿ‐-•…€]/g, "");
}

const styles = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 28, paddingHorizontal: 28, fontFamily: "Helvetica", fontSize: 9, color: INK },
  band: { backgroundColor: NAVY, marginTop: -28, marginHorizontal: -28, paddingHorizontal: 28, paddingTop: 22, paddingBottom: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  stripe: { height: 4, backgroundColor: GOLD, marginHorizontal: -28 },
  logo: { width: 40, height: 40 },
  eyebrow: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: GOLD, letterSpacing: 2.2 },
  title: { fontSize: 22, fontFamily: "Helvetica-Bold", color: "#ffffff", marginTop: 2 },
  sub: { fontSize: 8.5, color: "#c9d3e6", marginTop: 2 },
  h2: { fontSize: 8, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1.8, marginTop: 12, marginBottom: 6, paddingBottom: 3, borderBottom: `1.5 solid ${GOLD}` },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { width: 170, border: `1 solid ${RULE}`, borderRadius: 3, padding: 5 },
  cellHead: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 2 },
  cellNum: { width: 13, height: 13, borderRadius: 7, backgroundColor: NAVY, color: GOLD, fontSize: 7.5, fontFamily: "Helvetica-Bold", textAlign: "center", paddingTop: 2.5 },
  cellName: { flex: 1, fontSize: 9.5, fontFamily: "Helvetica-Bold", color: NAVY },
  cellMeta: { fontSize: 6.5, color: FAINT, marginTop: 1 },
  keyLine: { fontSize: 7.5, lineHeight: 1.3, color: INK, marginTop: 2 },
  columns: { flexDirection: "row", gap: 16 },
  colWide: { flex: 1.25 },
  colNarrow: { flex: 1 },
  headline: { fontSize: 11, fontFamily: "Helvetica-Bold", color: NAVY, lineHeight: 1.3, marginBottom: 6 },
  planRow: { flexDirection: "row", gap: 7, marginBottom: 4.5, alignItems: "flex-start" },
  planNum: { width: 15, height: 15, borderRadius: 8, backgroundColor: NAVY, color: GOLD, fontSize: 8, fontFamily: "Helvetica-Bold", textAlign: "center", paddingTop: 3.5 },
  planText: { flex: 1, fontSize: 9.5, lineHeight: 1.3, paddingTop: 1.5 },
  player: { flexDirection: "row", gap: 7, marginBottom: 6, alignItems: "flex-start" },
  jersey: { width: 24, height: 24, borderRadius: 12, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  jerseyText: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: GOLD },
  playerBody: { flex: 1 },
  playerName: { fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY },
  playerText: { fontSize: 8, lineHeight: 1.3, color: INK, marginTop: 1 },
  playerLabel: { fontSize: 6.5, fontFamily: "Helvetica-Bold", color: FAINT, letterSpacing: 1 },
  footer: { position: "absolute", bottom: 14, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", borderTop: `1 solid ${RULE}`, paddingTop: 4 },
  footText: { fontSize: 6.5, color: FAINT },
});

const MAX_KEYS = 2;

function PlayCell({ play, n, diagramHeight }: { play: ExportPlay; n: number; diagramHeight: number }) {
  const idx = actionFrameIndex(play.frames);
  const frame = play.frames[idx];
  const region = computeExportRegion([frame]);
  return (
    <View style={styles.cell} wrap={false}>
      <View style={styles.cellHead}>
        <Text style={styles.cellNum}>{n}</Text>
        <Text style={styles.cellName}>{pdfText(play.name)}</Text>
      </View>
      <PlayDiagram frame={frame} region={region} height={diagramHeight} />
      <Text style={styles.cellMeta}>
        {pdfText(play.categoryLabel).toUpperCase()}
        {play.frames.length > 1 ? `  ·  STEP ${idx + 1} OF ${play.frames.length}` : ""}
      </Text>
      {play.keys.slice(0, MAX_KEYS).map((k, i) => (
        <Text key={i} style={styles.keyLine}>
          {"• "}
          {pdfText(clip(k, 70))}
        </Text>
      ))}
    </View>
  );
}

export function GamedayDocument({ data }: { data: GamedayData }) {
  const { plays, opponent } = data;
  const doc = opponent?.doc;
  const plan = doc ? sectionLines(doc.sections.game_plan).slice(0, 6) : [];
  const players = doc ? keyPlayers(doc.players, 4) : [];
  const hasOpponent = !!opponent && (plan.length > 0 || players.length > 0 || !!doc?.headline);
  // Plays-only sheets use the room the opponent block would have taken.
  const rows = Math.ceil(plays.length / 3);
  const diagramHeight = hasOpponent ? (rows > 1 ? 140 : 170) : rows > 1 ? 210 : 250;
  const date = doc?.gameDate ? formatGameDate(doc.gameDate) : "";

  return (
    <Document title={`Game-day sheet${opponent ? ` - ${opponent.name}` : ""}`} author={data.teamName}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.band}>
          {data.logoDataUri ? <Image src={data.logoDataUri} style={styles.logo} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>GAME DAY</Text>
            <Text style={styles.title}>{opponent ? `vs. ${pdfText(opponent.name)}` : pdfText(data.teamName)}</Text>
            <Text style={styles.sub}>{pdfText([data.teamName, data.teamSubtitle, date].filter(Boolean).join("  ·  "))}</Text>
          </View>
        </View>
        <View style={styles.stripe} />

        <Text style={styles.h2}>PLAYS TO RUN</Text>
        <View style={styles.grid}>
          {plays.map((p, i) => (
            <PlayCell key={p.id} play={p} n={i + 1} diagramHeight={diagramHeight} />
          ))}
        </View>

        {hasOpponent && doc && (
          <View style={styles.columns}>
            <View style={styles.colWide}>
              <Text style={styles.h2}>THEIR KEYS</Text>
              {doc.headline ? <Text style={styles.headline}>{pdfText(clip(doc.headline, 120))}</Text> : null}
              {plan.map((line, i) => (
                <View key={i} style={styles.planRow} wrap={false}>
                  <Text style={styles.planNum}>{i + 1}</Text>
                  <Text style={styles.planText}>{pdfText(clip(line, 130))}</Text>
                </View>
              ))}
            </View>
            {players.length > 0 && (
              <View style={styles.colNarrow}>
                <Text style={styles.h2}>KNOW BEFORE TIP</Text>
                {players.map((p) => (
                  <View key={p.id} style={styles.player} wrap={false}>
                    <View style={styles.jersey}>
                      <Text style={styles.jerseyText}>{pdfText(p.number.trim() || "?")}</Text>
                    </View>
                    <View style={styles.playerBody}>
                      <Text style={styles.playerName}>
                        {pdfText([p.name.trim(), p.label.trim()].filter(Boolean).join("  ·  ") || `#${p.number}`)}
                        {p.hand ? `  (${p.hand === "L" ? "LEFT" : "RIGHT"})` : ""}
                      </Text>
                      {p.plan.trim() ? (
                        <Text style={styles.playerText}>
                          <Text style={styles.playerLabel}>GUARD: </Text>
                          {pdfText(clip(p.plan, 90))}
                        </Text>
                      ) : null}
                      {p.tendencies.trim() ? (
                        <Text style={styles.playerText}>
                          <Text style={styles.playerLabel}>HE: </Text>
                          {pdfText(clip(p.tendencies, 90))}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text style={styles.footText}>{pdfText(data.teamName)} · Hardwood Lab</Text>
          <Text style={styles.footText}>Solid arrow = cut, zigzag = dribble, dashed = pass, H = handoff, dotted = shot, bar = screen</Text>
        </View>
      </Page>
    </Document>
  );
}
