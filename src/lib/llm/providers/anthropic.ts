import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { TokenUsage } from "../pricing";
import type {
  JsonRequest,
  JsonResponse,
  LlmClient,
  LlmContentPart,
  LlmFatalKind,
  LlmMessage,
  LlmSystemBlock,
} from "../types";
import { tuningFor } from "./anthropic-tuning";

/** The parts of the Anthropic SDK client the adapter uses; tests pass a fake. */
export type AnthropicMessages = Pick<Anthropic, "messages">;

/**
 * `LlmClient` on the Anthropic Messages API: JSON via structured outputs
 * (`output_config.format`), per-purpose thinking/effort from `tuningFor`,
 * `cacheable` system blocks as prompt-cache breakpoints, PDFs as document blocks.
 *
 * Structured outputs are used instead of a forced tool call because Sonnet 5.5
 * (allowed as writer model) rejects forced `tool_choice`. See DECISIONS.md.
 */
export function createAnthropicClient(sdk: AnthropicMessages): LlmClient {
  return {
    async generateJson(request: JsonRequest): Promise<JsonResponse> {
      // Send only the JSON schema; the SDK helper also strips constraints the API
      // does not support (the caller re-checks them with Zod).
      const { type, schema } = zodOutputFormat(request.schema);
      const tuning = tuningFor(request.model, request.purpose);
      const response = await sdk.messages.create({
        model: request.model,
        max_tokens: request.maxTokens,
        system: request.system.map(toSystemBlock),
        messages: request.messages.map(toMessage),
        ...tuning,
        output_config: { ...tuning.output_config, format: { type, schema } },
      });
      return {
        text: textOf(response),
        stopReason:
          response.stop_reason === "refusal"
            ? "refusal"
            : response.stop_reason === "max_tokens"
              ? "max_tokens"
              : "complete",
        usage: usageOf(response),
      };
    },
    classifyError: classifyAnthropicError,
  };
}

/** Anthropic errors that a retry cannot fix; rate limits, overload and network errors are retryable. */
export function classifyAnthropicError(error: unknown): LlmFatalKind | undefined {
  if (error instanceof Anthropic.AuthenticationError) return "auth";
  if (error instanceof Anthropic.PermissionDeniedError) return "auth";
  if (error instanceof Anthropic.NotFoundError) return "model";
  if (error instanceof Anthropic.BadRequestError) {
    return /credit balance/i.test(error.message) ? "credit" : "request";
  }
  return undefined;
}

function toSystemBlock(block: LlmSystemBlock): Anthropic.TextBlockParam {
  return block.cacheable
    ? { type: "text", text: block.text, cache_control: { type: "ephemeral" } }
    : { type: "text", text: block.text };
}

function toMessage(message: LlmMessage): Anthropic.MessageParam {
  return {
    role: message.role,
    content: typeof message.content === "string" ? message.content : message.content.map(toPart),
  };
}

function toPart(part: LlmContentPart): Anthropic.ContentBlockParam {
  if (part.type === "text") return { type: "text", text: part.text };
  return {
    type: "document",
    source: { type: "base64", media_type: "application/pdf", data: part.data },
    ...(part.title ? { title: part.title } : {}),
  };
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
