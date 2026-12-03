import { describe, expect, it } from "vitest";
import {
  emailFromUrlField,
  extractContactPerson,
  extractEmail,
  normalizeUrl,
} from "@/lib/jobs/contact";

describe("extractEmail", () => {
  it("finds the first application address, lowercased, without trailing dots", () => {
    expect(extractEmail("Bewerbung bitte an Bewerbung@Firma.DE.")).toBe("bewerbung@firma.de");
  });
  it("skips noreply and privacy addresses", () => {
    expect(
      extractEmail("Fragen: noreply@firma.de oder datenschutz@firma.de, Bewerbung: jobs@firma.de"),
    ).toBe("jobs@firma.de");
  });
  it("returns undefined without an address", () => {
    expect(extractEmail("Bewerben Sie sich über unser Portal.")).toBeUndefined();
  });
});

describe("extractContactPerson", () => {
  it("finds a named contact near an application cue", () => {
    expect(extractContactPerson("Ihr Ansprechpartner ist Herr Malte Langermann.")).toBe(
      "Herr Malte Langermann",
    );
  });
  it("keeps academic titles and normalizes Herrn", () => {
    expect(extractContactPerson("Bewerbung zu Händen Herrn Dr. Jens Weber")).toBe(
      "Herr Dr. Jens Weber",
    );
    expect(extractContactPerson("Kontakt: Frau Schmidt-Lange, Tel. 0551 123")).toBe(
      "Frau Schmidt-Lange",
    );
  });
  it("ignores mentions without a cue and prose that is not a name", () => {
    expect(extractContactPerson("Unser Gründer Herr Maier liebt Kaffee.")).toBeUndefined();
    expect(
      extractContactPerson("Bei Fragen hilft Ihnen Frau oder Herr der Personalabteilung."),
    ).toBeUndefined();
  });
});

describe("normalizeUrl", () => {
  it("adds https to bare hosts and keeps http(s)", () => {
    expect(normalizeUrl("www.firma.de/jobs")).toBe("https://www.firma.de/jobs");
    expect(normalizeUrl("http://firma.de")).toBe("http://firma.de/");
  });
  it("rejects email addresses and URLs with credentials", () => {
    expect(normalizeUrl("bewerbung@cassel.de")).toBeUndefined();
    expect(normalizeUrl("mailto:jobs@firma.de")).toBeUndefined();
    expect(normalizeUrl("https://bank.de@evil.example/login")).toBeUndefined();
  });
  it("rejects empty and invalid values", () => {
    expect(normalizeUrl("")).toBeUndefined();
    expect(normalizeUrl(null)).toBeUndefined();
    expect(normalizeUrl("https://")).toBeUndefined();
  });
});

describe("emailFromUrlField", () => {
  it("recognizes bare and mailto addresses only", () => {
    expect(emailFromUrlField(" Bewerbung@Cassel.de ")).toBe("bewerbung@cassel.de");
    expect(emailFromUrlField("mailto:jobs@firma.de")).toBe("jobs@firma.de");
    expect(emailFromUrlField("https://firma.de/jobs")).toBeUndefined();
    expect(emailFromUrlField(undefined)).toBeUndefined();
  });
});
