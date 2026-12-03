import { describe, expect, it } from "vitest";
import { fieldErrors, searchFormSchema } from "@/lib/candidates/search-form";

const valid = {
  candidateId: "c1",
  fullName: "Lena Müller",
  street: "Weender Straße 12",
  postalCode: "37073",
  city: "Göttingen",
  email: "lena@example.org",
  phone: "",
  desiredJob: "Frontend-Entwicklerin",
  applicationsWanted: "10",
  searchCity: "Göttingen",
  radiusKm: "25",
  threshold: "70",
  skills: ["React"],
  languages: [{ name: "Deutsch", level: "NATIVE" }],
  summary: "Kurzprofil",
};

describe("searchFormSchema", () => {
  it("accepts and coerces a valid form", () => {
    const parsed = searchFormSchema.parse(valid);
    expect(parsed.applicationsWanted).toBe(10);
    expect(parsed.radiusKm).toBe(25);
    expect(parsed.threshold).toBe(70);
  });

  it("allows empty optional contact fields", () => {
    expect(
      searchFormSchema.safeParse({ ...valid, email: "", postalCode: "", street: "" }).success,
    ).toBe(true);
  });

  it("reports German messages per field", () => {
    const result = searchFormSchema.safeParse({
      ...valid,
      postalCode: "123",
      email: "nope",
      applicationsWanted: "31",
      radiusKm: "30",
      desiredJob: "",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors(result.error);
    expect(errors.postalCode).toMatch(/PLZ/);
    expect(errors.email).toMatch(/E-Mail/);
    expect(errors.applicationsWanted).toMatch(/30/);
    expect(errors.radiusKm).toMatch(/Umkreis/);
    expect(errors.desiredJob).toMatch(/Stelle/);
  });
});
