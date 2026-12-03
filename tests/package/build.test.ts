import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildPackage } from "@/lib/package/build";
import { sampleInput } from "./sample";

const isPdf = (bytes: Uint8Array | undefined) =>
  bytes !== undefined && strFromU8(bytes.subarray(0, 5)) === "%PDF-";

describe("buildPackage", () => {
  it("zips the overview PDF, the CSV and one letter PDF per job", async () => {
    const built = await buildPackage(sampleInput, new Date("2026-12-03T10:00:00Z"));
    expect(built.fileName).toBe("Lena_Mueller-Luedenscheidt_Bewerbungen_2026-12-03.zip");

    const files = unzipSync(built.bytes);
    expect(Object.keys(files).sort()).toEqual([
      "00_Uebersicht.pdf",
      "Anschreiben/01_Suesswaren-Groesse-und-Soehne-GmbH_Frontend-Entwickler-React-und-TypeScript.pdf",
      "Anschreiben/02_cmd-C-calc-A0-AG_Webentwickler-in.pdf",
      "Uebersicht.csv",
    ]);
    expect(isPdf(files["00_Uebersicht.pdf"])).toBe(true);
    expect(isPdf(files["Anschreiben/02_cmd-C-calc-A0-AG_Webentwickler-in.pdf"])).toBe(true);

    const csvBytes = files["Uebersicht.csv"]!;
    // UTF-8 BOM (TextDecoder strips it when decoding, so check the bytes).
    expect([...csvBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = strFromU8(csvBytes);
    expect(csv.startsWith("Nr.;Stelle;Firma;Ort;")).toBe(true);
    expect(csv).toContain(
      "1;Frontend-Entwickler (m/w/d) React & TypeScript;Süßwaren Größe & Söhne GmbH;Höxter;46;87;E-Mail;bewerbung@suesswaren.example;10000-1206302328-S",
    );
    expect(csv).toContain("'=cmd|' /C calc'!A0 AG");
  }, 30_000);
});
