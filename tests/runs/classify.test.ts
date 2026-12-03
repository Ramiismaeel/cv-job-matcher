import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { classifyClaudeError } from "@/lib/runs/runner";
import { t } from "@/i18n";

function apiError(status: number, message: string) {
  return Anthropic.APIError.generate(status, { error: { message } }, message, new Headers());
}

describe("classifyClaudeError", () => {
  it("treats auth, model and credit problems as fatal", () => {
    expect(classifyClaudeError(apiError(401, "invalid x-api-key"))).toBe(t.run.errors.claudeAuth);
    expect(classifyClaudeError(apiError(404, "model not found"))).toBe(t.run.errors.claudeModel);
    expect(classifyClaudeError(apiError(400, "Your credit balance is too low"))).toBe(
      t.run.errors.claudeCredit,
    );
  });
  it("leaves rate limits, overload and network errors to the retry logic", () => {
    expect(classifyClaudeError(apiError(429, "rate limited"))).toBeUndefined();
    expect(classifyClaudeError(apiError(529, "overloaded"))).toBeUndefined();
    expect(classifyClaudeError(new TypeError("fetch failed"))).toBeUndefined();
  });
});
