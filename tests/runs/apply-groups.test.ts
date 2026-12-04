import { describe, expect, it } from "vitest";
import { appliesByEmail, groupByApplyRoute } from "@/lib/runs/apply-groups";

type Job = { applyType: "EXTERNAL_URL" | "EMAIL" | "PORTAL"; applyEmail: string | null };
const row = (id: string, job: Job) => ({ id, job });

describe("groupByApplyRoute", () => {
  it("puts direct e-mail applications first and keeps the order inside each group", () => {
    const rows = [
      row("a", { applyType: "PORTAL", applyEmail: null }),
      row("b", { applyType: "EMAIL", applyEmail: "jobs@firma.de" }),
      row("c", { applyType: "EXTERNAL_URL", applyEmail: "info@firma.de" }),
      row("d", { applyType: "EMAIL", applyEmail: "hr@firma.de" }),
    ];
    const { email, other } = groupByApplyRoute(rows);
    expect(email.map((r) => r.id)).toEqual(["b", "d"]);
    expect(other.map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("needs both the e-mail route and an address", () => {
    expect(appliesByEmail({ applyType: "EMAIL", applyEmail: null })).toBe(false);
    // An address next to an online form is not a direct e-mail application.
    expect(appliesByEmail({ applyType: "EXTERNAL_URL", applyEmail: "a@b.de" })).toBe(false);
    expect(appliesByEmail({ applyType: "EMAIL", applyEmail: "a@b.de" })).toBe(true);
  });
});
