import type { z } from "zod";
import { llmLimiter } from "@/lib/concurrency";
import { computeCostUsd, type TokenUsage } from "./pricing";
import type { LlmClient, LlmMessage, LlmPurpose, LlmSystemBlock } from "./types";

export interface UsageEvent extends TokenUsage {
  model: string;
  purpose: LlmPurpose;
  costUsd: number;
}

export class LlmOutputError extends Error {
  constructor(
    message: string,
    readonly kind: "invalid_output" | "refusal" | "truncated",
  ) {
    super(message);
    this.name = "LlmOutputError";
  }
}

export interface StructuredCallParams<S extends z.ZodType> {
  client: LlmClient;
  model: string;
  purpose: LlmPurpose;
  schema: S;
  /** System blocks, stable prefix first (mark its last block `cacheable`). */
  system: LlmSystemBlock[];
  messages: LlmMessage[];
  maxTokens: number;
  /** Called once per API response (including the retry), e.g. to persist cost. */
  onUsage: (event: UsageEvent) => Promise<void>;
}

export interface StructuredResult<T> {
  data: T;
  costUsd: number;
  attempts: number;
}

/**
 * One structured call: JSON output constrained by the Zod schema (the provider
 * enforces it where it can), validated again with Zod, retried once with the
 * validation errors when the output does not validate.
 */
export async function callStructured<S extends z.ZodType>(
  params: StructuredCallParams<S>,
): Promise<StructuredResult<z.infer<S>>> {
  const messages: LlmMessage[] = [...params.messages];
  let totalCost = 0;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await llmLimiter(() =>
      params.client.generateJson({
        model: params.model,
        purpose: params.purpose,
        schema: params.schema,
        system: params.system,
        messages,
        maxTokens: params.maxTokens,
      }),
    );

    const costUsd = computeCostUsd(params.model, response.usage);
    totalCost += costUsd;
    await params.onUsage({
      ...response.usage,
      model: params.model,
      purpose: params.purpose,
      costUsd,
    });

    if (response.stopReason === "refusal") {
      throw new LlmOutputError("The model declined the request.", "refusal");
    }

    const text = response.text;
    let problem: string;
    if (response.stopReason === "max_tokens") {
      problem = "Your previous answer was cut off. Answer again, more concisely, as complete JSON.";
    } else {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      const result = params.schema.safeParse(parsed);
      if (result.success) return { data: result.data, costUsd: totalCost, attempts: attempt };
      const issues =
        parsed === undefined
          ? "  - the answer was not valid JSON"
          : result.error.issues
              .slice(0, 10)
              .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
              .join("\n");
      problem = `Your previous answer did not pass validation:\n${issues}\nReturn corrected, complete JSON.`;
    }

    if (attempt === 2) {
      throw new LlmOutputError(
        `Structured output invalid after retry (${params.purpose}).`,
        response.stopReason === "max_tokens" ? "truncated" : "invalid_output",
      );
    }
    // Retry: show the model its own answer and what was wrong with it.
    messages.push({ role: "assistant", content: text || "{}" });
    messages.push({ role: "user", content: problem });
  }
  // Unreachable: the loop either returns or throws.
  throw new LlmOutputError("unreachable", "invalid_output");
}
