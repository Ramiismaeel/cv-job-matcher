import { describe, expect, it } from "vitest";
import { tuningFor } from "@/lib/llm/providers/anthropic-tuning";

describe("tuningFor", () => {
  it("turns thinking off on Haiku for mechanical tasks", () => {
    expect(tuningFor("claude-haiku-5-5", "SCORE")).toEqual({
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
    });
  });

  it("uses between_tools on Sonnet 5.5 (disabled is rejected there)", () => {
    expect(tuningFor("claude-sonnet-5-5", "CV_EXTRACT").thinking).toEqual({
      type: "between_tools",
    });
  });

  it("omits thinking on Opus 5.5 and relies on low effort", () => {
    expect(tuningFor("claude-opus-5-5", "QUERY_EXPAND")).toEqual({
      output_config: { effort: "low" },
    });
  });

  it("gives letters adaptive thinking at medium effort on every model", () => {
    for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5"]) {
      expect(tuningFor(model, "LETTER")).toEqual({
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
      });
    }
  });
});
