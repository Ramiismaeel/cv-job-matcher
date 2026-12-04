import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/env";
import { createAnthropicClient } from "./providers/anthropic";
import type { LlmClient } from "./types";

/**
 * The app's LLM clients. This file is the only place that picks the provider:
 * to switch, return another `LlmClient` implementation here.
 */

let client: LlmClient | undefined;

/**
 * Client for requests from the UI (CV extraction). The Anthropic SDK retries
 * 408/409/429/5xx and connection errors with exponential backoff (honouring
 * `retry-after`); we raise the retry count from the default 2 to 4.
 */
export function llmClient(): LlmClient {
  client ??= createAnthropicClient(
    new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 4, timeout: 90_000 }),
  );
  return client;
}

let runnerClient: LlmClient | undefined;

/**
 * Client for the step runner (45 s timeout: letters think): shorter timeout and fewer retries, so one slow
 * request cannot outlive the tick's 60 s function limit. A request cut off
 * by the limit is simply redone by the next tick (steps are idempotent).
 */
export function llmClientForRunner(): LlmClient {
  runnerClient ??= createAnthropicClient(
    new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 45_000 }),
  );
  return runnerClient;
}

export type { LlmClient } from "./types";
