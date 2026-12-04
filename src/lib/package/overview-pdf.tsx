import { Document, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatSearchArea } from "@/lib/format";
import { PDF_FONT, registerPdfFonts } from "./fonts";
import { cityForAddress } from "./names";
import { APPLY_LABEL, applyTarget, displayUrl, wrapToken } from "./overview";
import type { PackageInput } from "./types";

const mm = (value: number) => value * 2.8346;

const COLUMNS = [
  { key: "nr", label: "Nr.", width: "4%" },
  { key: "title", label: "Stelle", width: "20%" },
  { key: "company", label: "Firma", width: "16%" },
  { key: "city", label: "Ort", width: "10%" },
  { key: "distance", label: "Entf.", width: "6%" },
  { key: "score", label: "Match", width: "6%" },
  { key: "route", label: "Weg", width: "6%" },
  { key: "target", label: "Link / E-Mail", width: "20%" },
  { key: "ref", label: "Referenznummer", width: "12%" },
] as const;

const styles = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT,
    fontSize: 8.5,
    lineHeight: 1.3,
    padding: mm(14),
    color: "#111111",
  },
  title: { fontSize: 15, fontWeight: 700 },
  meta: { marginTop: mm(4), fontSize: 9.5, color: "#444444" },
  table: { marginTop: mm(6), borderTopWidth: 0.8, borderColor: "#111111" },
  row: { flexDirection: "row", borderBottomWidth: 0.4, borderColor: "#BBBBBB" },
  head: { flexDirection: "row", borderBottomWidth: 0.8, borderColor: "#111111", fontWeight: 700 },
  cell: { paddingVertical: mm(1.4), paddingRight: mm(1.5) },
  link: { color: "#1d4ed8", textDecoration: "none" },
  footer: {
    position: "absolute",
    bottom: mm(8),
    left: mm(14),
    right: mm(14),
    fontSize: 7.5,
    color: "#666666",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

export function OverviewDocument({
  input,
  generatedOn,
}: {
  input: PackageInput;
  generatedOn: string;
}) {
  const { candidate, params, rows } = input;
  return (
    <Document
      title={`Bewerbungsübersicht ${candidate.fullName}`}
      author={candidate.fullName}
      language="de-DE"
    >
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.title}>Bewerbungsübersicht: {candidate.fullName}</Text>
        <Text style={styles.meta}>
          {params.desiredJob} · {formatSearchArea(params)} · Mindest-Match {params.threshold} % ·{" "}
          {rows.length} Bewerbungen · erstellt am {generatedOn}
        </Text>

        <View style={styles.table}>
          <View style={styles.head} fixed>
            {COLUMNS.map((c) => (
              <Text key={c.key} style={[styles.cell, { width: c.width }]}>
                {c.label}
              </Text>
            ))}
          </View>
          {rows.map((row) => {
            const target = applyTarget(row);
            const href =
              row.applyType === "EMAIL" && row.applyEmail ? `mailto:${row.applyEmail}` : target;
            const values: Record<(typeof COLUMNS)[number]["key"], string> = {
              nr: String(row.position),
              title: row.title,
              company: row.company,
              city: cityForAddress(row.city),
              distance: row.distanceKm === null ? "–" : `${Math.round(row.distanceKm)} km`,
              score: row.score === null ? "–" : `${row.score} %`,
              route: APPLY_LABEL[row.applyType],
              target: wrapToken(row.applyType === "EMAIL" ? target : displayUrl(target, 56), 28),
              ref: row.referenceNumber ? wrapToken(row.referenceNumber, 20) : "–",
            };
            return (
              <View key={row.position} style={styles.row} wrap={false}>
                {COLUMNS.map((c) =>
                  c.key === "target" && target ? (
                    <Text key={c.key} style={[styles.cell, { width: c.width }]}>
                      <Link src={href} style={styles.link}>
                        {values.target}
                      </Link>
                    </Text>
                  ) : (
                    <Text key={c.key} style={[styles.cell, { width: c.width }]}>
                      {values[c.key]}
                    </Text>
                  ),
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.footer} fixed>
          <Text>{candidate.fullName} · Bewerbungsübersicht</Text>
          <Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderOverviewPdf(
  input: PackageInput,
  generatedOn: string,
): Promise<Uint8Array> {
  registerPdfFonts();
  return new Uint8Array(
    await renderToBuffer(<OverviewDocument input={input} generatedOn={generatedOn} />),
  );
}
