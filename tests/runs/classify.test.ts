import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { classifyAnthropicError, createAnthropicClient } from "@/lib/llm/providers/anthropic";
import type { AnthropicMessages } from "@/lib/llm/providers/anthropic";
import type { LlmClient } from "@/lib/llm/types";
import { fatalLlmMessage } from "@/lib/runs/runner";
import { t } from "@/i18n";

function apiError(status: number, message: string) {
  return Anthropic.APIError.generate(status, { error: { message } }, message, new Headers());
}

describe("classifyAnthropicError", () => {
  it("treats auth, model and credit problems as fatal", () => {
    expect(classifyAnthropicError(apiError(401, "invalid x-api-key"))).toBe("auth");
    expect(classifyAnthropicError(apiError(403, "permission denied"))).toBe("auth");
    expect(classifyAnthropicError(apiError(404, "model not found"))).toBe("model");
    expect(classifyAnthropicError(apiError(400, "Your credit balance is too low"))).toBe("credit");
    expect(classifyAnthropicError(apiError(400, "invalid request"))).toBe("request");
  });
  it("leaves rate limits, overload and network errors to the retry logic", () => {
    expect(classifyAnthropicError(apiError(429, "rate limited"))).toBeUndefined();
    expect(classifyAnthropicError(apiError(529, "overloaded"))).toBeUndefined();
    expect(classifyAnthropicError(new TypeError("fetch failed"))).toBeUndefined();
  });
});

describe("fatalLlmMessage", () => {
  const anthropicClient = createAnthropicClient({} as AnthropicMessages);

  it("maps the provider's fatal kinds to German messages", () => {
    expect(fatalLlmMessage(apiError(401, "invalid x-api-key"), anthropicClient)).toBe(
      t.run.errors.claudeAuth,
    );
    expect(fatalLlmMessage(apiError(404, "model not found"), anthropicClient)).toBe(
      t.run.errors.claudeModel,
    );
    expect(fatalLlmMessage(apiError(400, "Your credit balance is too low"), anthropicClient)).toBe(
      t.run.errors.claudeCredit,
    );
    expect(fatalLlmMessage(apiError(429, "rate limited"), anthropicClient)).toBeUndefined();
  });

  it("works with any provider's classification", () => {
    const other: LlmClient = {
      generateJson: () => Promise.reject(new Error("unused")),
      classifyError: (error) => (error === "bad key" ? "auth" : undefined),
    };
    expect(fatalLlmMessage("bad key", other)).toBe(t.run.errors.claudeAuth);
    expect(fatalLlmMessage("timeout", other)).toBeUndefined();
  });
});
