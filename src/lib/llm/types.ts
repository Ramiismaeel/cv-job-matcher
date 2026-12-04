import type { z } from "zod";
import type { TokenUsage } from "./pricing";

/**
 * Provider-neutral LLM interface. Everything outside `src/lib/llm/providers/`
 * talks to the model through these types only, so a provider can be swapped by
 * writing one `LlmClient` implementation (see `providers/anthropic.ts`).
 */

export type LlmPurpose = "CV_EXTRACT" | "QUERY_EXPAND" | "SCORE" | "LETTER";

/** One block of the system prompt. */
export interface LlmSystemBlock {
  text: string;
  /**
   * Marks the end of a stable prefix that is reused across calls (e.g. the
   * candidate profile for every scoring batch). Providers with prompt caching
   * cache everything up to here; others ignore it.
   */
  cacheable?: boolean;
}

export type LlmContentPart =
  | { type: "text"; text: string }
  /** A PDF file, base64-encoded. Providers that cannot read PDFs must reject it. */
  | { type: "pdf"; data: string; title?: string };

export interface LlmMessage {
  role: "user" | "assistant";
  content: string | LlmContentPart[];
}

export interface JsonRequest {
  model: string;
  purpose: LlmPurpose;
  /** The answer must be JSON matching this schema (the caller validates it again). */
  schema: z.ZodType;
  system: LlmSystemBlock[];
  messages: LlmMessage[];
  maxTokens: number;
}

export interface JsonResponse {
  /** The raw answer text (expected to be JSON). */
  text: string;
  /** `max_tokens`: cut off; `refusal`: the model declined; `complete`: anything else. */
  stopReason: "complete" | "max_tokens" | "refusal";
  usage: TokenUsage;
}

/**
 * Errors a retry cannot fix (configuration or account problems).
 * `auth`: bad key or no permission; `model`: unknown model; `credit`: account out of
 * credit; `request`: the provider rejected the request itself.
 */
export type LlmFatalKind = "auth" | "model" | "credit" | "request";

export interface LlmClient {
  /** One request for a JSON answer. Transient errors are retried inside the client. */
  generateJson(request: JsonRequest): Promise<JsonResponse>;
  /** The fatal kind of an error thrown by `generateJson`, or undefined if retrying may help. */
  classifyError(error: unknown): LlmFatalKind | undefined;
}
