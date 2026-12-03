import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { LetterContent } from "@/lib/letters/content";
import { PDF_FONT, registerPdfFonts } from "./fonts";
import { cityForAddress } from "./names";
import type { PackageCandidate } from "./types";

const mm = (value: number) => value * 2.8346;

/**
 * Anschreiben in the style of DIN 5008: sender top right, recipient address
 * field on the left (about 45 mm from the top), place and date right-aligned,
 * bold subject, salutation, left-aligned paragraphs, closing and name.
 * A4, 11 pt body text.
 */
const styles = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT,
    fontSize: 11,
    lineHeight: 1.45,
    paddingTop: mm(18),
    paddingBottom: mm(18),
    paddingLeft: mm(25),
    paddingRight: mm(20),
    color: "#111111",
  },
  sender: { alignSelf: "flex-end", textAlign: "right", fontSize: 9.5, lineHeight: 1.35 },
  senderName: { fontSize: 11, fontWeight: 700, marginBottom: mm(1) },
  recipient: { marginTop: mm(10), minHeight: mm(27), fontSize: 11, lineHeight: 1.35 },
  date: { marginTop: mm(8), textAlign: "right" },
  subject: { marginTop: mm(8), fontWeight: 700 },
  salutation: { marginTop: mm(6) },
  paragraph: { marginTop: mm(3.2) },
  closing: { marginTop: mm(6) },
  signature: { marginTop: mm(12) },
});

export interface LetterPdfData {
  candidate: PackageCandidate;
  recipient: {
    company: string;
    contactPerson: string | null;
    street: string | null;
    postalCode: string | null;
    city: string;
  };
  placeAndDate: string;
  letter: LetterContent;
}

export function LetterDocument({ data }: { data: LetterPdfData }) {
  const { candidate, recipient, letter } = data;
  const senderCity = [candidate.postalCode, candidate.city].filter(Boolean).join(" ");
  const recipientCity = [recipient.postalCode, cityForAddress(recipient.city)]
    .filter(Boolean)
    .join(" ");
  return (
    <Document title={letter.subject} author={candidate.fullName} language="de-DE">
      <Page size="A4" style={styles.page}>
        <View style={styles.sender}>
          <Text style={styles.senderName}>{candidate.fullName}</Text>
          {candidate.street ? <Text>{candidate.street}</Text> : null}
          {senderCity ? <Text>{senderCity}</Text> : null}
          {candidate.phone ? <Text>Tel.: {candidate.phone}</Text> : null}
          {candidate.email ? <Text>{candidate.email}</Text> : null}
        </View>

        <View style={styles.recipient}>
          <Text>{recipient.company}</Text>
          {recipient.contactPerson ? <Text>{recipient.contactPerson}</Text> : null}
          {recipient.street ? <Text>{recipient.street}</Text> : null}
          {recipientCity ? <Text>{recipientCity}</Text> : null}
        </View>

        <Text style={styles.date}>{data.placeAndDate}</Text>
        <Text style={styles.subject}>{letter.subject}</Text>
        <Text style={styles.salutation}>{letter.salutation}</Text>
        {letter.paragraphs.map((paragraph, i) => (
          <Text key={i} style={styles.paragraph}>
            {paragraph}
          </Text>
        ))}
        <View wrap={false}>
          <Text style={styles.closing}>{letter.closing}</Text>
          <Text style={styles.signature}>{letter.signatureName}</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderLetterPdf(data: LetterPdfData): Promise<Uint8Array> {
  registerPdfFonts();
  return new Uint8Array(await renderToBuffer(<LetterDocument data={data} />));
}
