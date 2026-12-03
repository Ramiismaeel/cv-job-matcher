import { strToU8, zipSync, type Zippable } from "fflate";
import { toCsv } from "./csv";
import { renderLetterPdf } from "./letter-pdf";
import { formatGermanDate } from "./dates";
import { letterFileName, placeAndDate, zipFileName } from "./names";
import { OVERVIEW_HEADER, overviewCells } from "./overview";
import { renderOverviewPdf } from "./overview-pdf";
import type { PackageInput } from "./types";

export interface BuiltPackage {
  fileName: string;
  bytes: Uint8Array;
  files: string[];
}

/**
 * The download package (spec §10): 00_Uebersicht.pdf, Uebersicht.csv and one
 * Anschreiben PDF per job, zipped. Pure: no DB, no storage.
 */
export async function buildPackage(input: PackageInput, now: Date): Promise<BuiltPackage> {
  const { candidate, rows, timeZone } = input;
  const dateLine = placeAndDate(candidate.city, now, timeZone);
  const files: Zippable = {};

  files["00_Uebersicht.pdf"] = await renderOverviewPdf(input, formatGermanDate(now, timeZone));
  files["Uebersicht.csv"] = strToU8(toCsv(OVERVIEW_HEADER, rows.map(overviewCells)));

  for (const row of rows) {
    files[letterFileName(row.position, row.company, row.title)] = await renderLetterPdf({
      candidate,
      recipient: {
        company: row.company,
        contactPerson: row.contactPerson,
        street: row.street,
        postalCode: row.postalCode,
        city: row.city,
      },
      placeAndDate: dateLine,
      letter: row.letter,
    });
  }

  const mtime = now;
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, data]) => [
        name,
        // PDFs are already compressed; store them, deflate the CSV.
        [data as Uint8Array, { level: name.endsWith(".pdf") ? 0 : 6, mtime }],
      ]),
    ),
  );
  return {
    fileName: zipFileName(candidate.fullName, now, timeZone),
    bytes,
    files: Object.keys(files),
  };
}
