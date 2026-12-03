import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/env";

let client: Anthropic | undefined;

/**
 * Shared Anthropic client. The SDK retries 408/409/429/5xx and connection errors
 * with exponential backoff (honouring `retry-after`); we raise the retry count
 * from the default 2 to 4.
 */
export function anthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 4, timeout: 90_000 });
  return client;
}

/** The parts of the client the app uses; tests pass a fake. */
export type MessagesClient = Pick<Anthropic, "messages">;
