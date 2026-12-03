import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/package/csv";
import { wrapToken } from "@/lib/package/overview";
import {
  cityForAddress,
  isoDateIn,
  letterFileName,
  placeAndDate,
  safeFilePart,
  transliterate,
  zipFileName,
} from "@/lib/package/names";
import { applyTarget, displayUrl } from "@/lib/package/overview";

describe("file names", () => {
  it("transliterates German characters", () => {
    expect(transliterate("Größe Übermaß Ärger straße é")).toBe(
      "Groesse Uebermass Aerger strasse e",
    );
  });
  it("builds safe parts", () => {
    expect(safeFilePart("Süßwaren Größe & Söhne GmbH")).toBe("Suesswaren-Groesse-und-Soehne-GmbH");
    expect(safeFilePart("../../etc/passwd")).toBe("etc-passwd");
    expect(safeFilePart("***")).toBe("x");
    expect(safeFilePart("a".repeat(80), 10)).toHaveLength(10);
  });
  it("names the ZIP {Vorname}_{Nachname}_Bewerbungen_{YYYY-MM-DD}.zip", () => {
    const date = new Date("2026-12-03T23:30:00Z"); // already 4 December in Berlin
    expect(zipFileName("Jürgen Peter Weiß", date, "Europe/Berlin")).toBe(
      "Juergen_Weiss_Bewerbungen_2026-12-04.zip",
    );
    expect(zipFileName("Madonna", date, "Europe/Berlin")).toBe(
      "Madonna_Bewerbungen_2026-12-04.zip",
    );
    expect(isoDateIn(date, "UTC")).toBe("2026-12-03");
  });
  it("names letters Anschreiben/{NN}_{Firma}_{Stelle}.pdf without gender suffix", () => {
    expect(letterFileName(3, "Müller AG", "Koch (m/w/d)")).toBe(
      "Anschreiben/03_Mueller-AG_Koch.pdf",
    );
  });
});

describe("placeAndDate / cityForAddress", () => {
  it("formats 'Göttingen, 3. Dezember 2026' in the app time zone", () => {
    expect(placeAndDate("Göttingen", new Date("2026-12-03T10:00:00Z"), "Europe/Berlin")).toBe(
      "Göttingen, 3. Dezember 2026",
    );
    expect(placeAndDate(null, new Date("2026-12-03T10:00:00Z"), "Europe/Berlin")).toBe(
      "3. Dezember 2026",
    );
  });
  it("drops the federal state BA appends to cities", () => {
    expect(cityForAddress("Kassel, Hessen")).toBe("Kassel");
    expect(cityForAddress("Ludwigsburg, Württemberg")).toBe("Ludwigsburg");
    expect(cityForAddress("Frankfurt am Main")).toBe("Frankfurt am Main");
    expect(cityForAddress("Halle (Saale), Sachsen-Anhalt")).toBe("Halle (Saale)");
  });
});

describe("toCsv", () => {
  it("writes UTF-8 BOM, semicolons, CRLF and quotes when needed", () => {
    const csv = toCsv(
      ["Nr.", "Firma"],
      [
        [1, 'Müller; "Söhne"'],
        [2, null],
      ],
    );
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe('﻿Nr.;Firma\r\n1;"Müller; ""Söhne"""\r\n2;\r\n');
  });
  it("neutralizes spreadsheet formulas from job data", () => {
    expect(toCsv(["a"], [['=HYPERLINK("x")'], ["+1"], ["-2"], ["@sum"]])).toBe(
      '﻿a\r\n"\'=HYPERLINK(""x"")"\r\n\'+1\r\n\'-2\r\n\'@sum\r\n',
    );
  });
});

describe("overview helpers", () => {
  it("shows the email for EMAIL and the URL otherwise", () => {
    expect(applyTarget({ applyType: "EMAIL", applyEmail: "a@b.de", applyUrl: null })).toBe(
      "a@b.de",
    );
    expect(applyTarget({ applyType: "PORTAL", applyEmail: null, applyUrl: "https://x.de" })).toBe(
      "https://x.de",
    );
  });
  it("shortens URLs for the PDF table", () => {
    expect(displayUrl("https://www.yourfirm.de/job/detail/YF-48852/?utm_source=x")).toBe(
      "yourfirm.de/job/detail/YF-48852/",
    );
    expect(displayUrl(`https://a.de/${"x".repeat(80)}`)).toHaveLength(42);
  });
});

describe("wrapToken", () => {
  it("breaks after separators and keeps every character", () => {
    const url = "arbeitsagentur.de/jobsuche/jobdetail/10000-1206302328-S";
    const wrapped = wrapToken(url, 28);
    expect(wrapped.split("\n")).toEqual([
      "arbeitsagentur.de/jobsuche/",
      "jobdetail/10000-1206302328-S",
    ]);
    expect(wrapped.replaceAll("\n", "")).toBe(url);
    expect(wrapToken("short", 28)).toBe("short");
    expect(wrapToken("a".repeat(30), 28).split("\n")).toEqual(["a".repeat(28), "aa"]);
  });
});
