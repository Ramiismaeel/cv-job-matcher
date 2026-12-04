import { describe, expect, it } from "vitest";
import { LETTER_ACCEPT_MAX_WORDS } from "@/lib/letters/generate";
import { renderLetterPdf } from "@/lib/package/letter-pdf";
import { sampleInput } from "./sample";

/** Realistic German letter prose (about 6.7 characters per word incl. space). */
const PROSE = (
  "in den vergangenen Jahren habe ich als Teamleiter in der Montage von Solaranlagen gearbeitet " +
  "und dabei Projekte von der Planung bis zur Übergabe an den Kunden begleitet. Ich habe ein Team " +
  "von Technikern koordiniert, Zeitpläne abgestimmt und darauf geachtet, dass alle Arbeiten sicher " +
  "und sauber ausgeführt werden. Die Fehlersuche an Wechselrichtern und Modulen gehört für mich " +
  "ebenso zum Alltag wie die Prüfung der Verkabelung und die Dokumentation der Ergebnisse. Ihre " +
  "Anzeige spricht mich an, weil Sie jemanden suchen, der Verantwortung übernimmt und gerne direkt " +
  "beim Kunden arbeitet. Mit meinem Studium der Physik verstehe ich die technischen Grundlagen gut " +
  "und kann sie Kunden verständlich erklären. Gerne bringe ich meine Erfahrung in Ihr Team ein."
).split(" ");

const words = (n: number, offset: number) =>
  Array.from({ length: n }, (_, i) => PROSE[(i + offset) % PROSE.length]).join(" ");

function pageCount(pdf: Uint8Array): number {
  return Number(
    Buffer.from(pdf)
      .toString("latin1")
      .match(/\/Count\s+(\d+)/)?.[1],
  );
}

describe("letter PDF", () => {
  it("fits the longest accepted letter on one A4 page", async () => {
    const total = LETTER_ACCEPT_MAX_WORDS;
    const split = [0.25, 0.3, 0.25, 0.2].map((f) => Math.round(total * f));
    const pdf = await renderLetterPdf({
      candidate: sampleInput.candidate,
      recipient: {
        company: "Muster Solar Energiesysteme GmbH & Co. KG",
        contactPerson: "Frau Dr. Schmidt",
        street: "Frankfurter Straße 120",
        postalCode: "65760",
        city: "Eschborn",
      },
      placeAndDate: "Eschborn, 4. Dezember 2026",
      letter: {
        subject: "Bewerbung als Photovoltaik-Techniker (m/w/d) – Referenznummer 10001-1003964472-S",
        salutation: "Sehr geehrte Frau Dr. Schmidt,",
        paragraphs: split.map((n, i) => words(n, i * 17)),
        closing: "Mit freundlichen Grüßen",
        signatureName: sampleInput.candidate.fullName,
      },
    });
    expect(pageCount(pdf)).toBe(1);
  }, 30_000);
});
