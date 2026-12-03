import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { claudeLimiter } from "@/lib/concurrency";
import { computeCostUsd, type TokenUsage } from "./pricing";
import { tuningFor, type LlmPurpose } from "./models";
import type { MessagesClient } from "./client";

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
  client: MessagesClient;
  model: string;
  purpose: LlmPurpose;
  schema: S;
  /** Cacheable system blocks (stable prefix first). */
  system: Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
  maxTokens: number;
  /** Called once per API response (including the retry), e.g. to persist cost. */
  onUsage: (event: UsageEvent) => Promise<void>;
}

export interface StructuredResult<T> {
  data: T;
  costUsd: number;
  attempts: number;
}

function usageOf(message: Anthropic.Message): TokenUsage {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
  };
}

function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
}

/**
 * One structured call: JSON output constrained by the Zod schema
 * (`output_config.format`), validated again with Zod, retried once with the
 * validation errors when the output does not validate.
 *
 * Structured outputs are used instead of a forced tool call because Sonnet 5.5
 * (allowed as writer model) rejects forced `tool_choice`. See DECISIONS.md.
 */
export async function callStructured<S extends z.ZodType>(
  params: StructuredCallParams<S>,
): Promise<StructuredResult<z.infer<S>>> {
  // Send only the JSON schema; the SDK helper also strips constraints the API
  // does not support (Zod re-checks them below).
  const { type, schema: jsonSchema } = zodOutputFormat(params.schema);
  const tuning = tuningFor(params.model, params.purpose);
  const messages: Anthropic.MessageParam[] = [...params.messages];
  let totalCost = 0;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await claudeLimiter(() =>
      params.client.messages.create({
        model: params.model,
        max_tokens: params.maxTokens,
        system: params.system,
        messages,
        ...tuning,
        output_config: { ...tuning.output_config, format: { type, schema: jsonSchema } },
      }),
    );

    const usage = usageOf(response);
    const costUsd = computeCostUsd(params.model, usage);
    totalCost += costUsd;
    await params.onUsage({ ...usage, model: params.model, purpose: params.purpose, costUsd });

    if (response.stop_reason === "refusal") {
      throw new LlmOutputError("The model declined the request.", "refusal");
    }

    const text = textOf(response);
    let problem: string;
    if (response.stop_reason === "max_tokens") {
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
        response.stop_reason === "max_tokens" ? "truncated" : "invalid_output",
      );
    }
    // Retry: show the model its own answer and what was wrong with it.
    messages.push({ role: "assistant", content: text || "{}" });
    messages.push({ role: "user", content: problem });
  }
  // Unreachable: the loop either returns or throws.
  throw new LlmOutputError("unreachable", "invalid_output");
}
