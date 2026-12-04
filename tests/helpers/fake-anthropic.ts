import type Anthropic from "@anthropic-ai/sdk";
import { createAnthropicClient, type AnthropicMessages } from "@/lib/llm/providers/anthropic";

type Reply = Partial<Anthropic.Message> & { text?: string };

/** Builds a Messages API response like the SDK returns. */
export function message(reply: Reply): Anthropic.Message {
  const { text, ...rest } = reply;
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: text === undefined ? [] : [{ type: "text", text, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 1000,
      output_tokens: 200,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
    ...rest,
  } as Anthropic.Message;
}

/**
 * `LlmClient` backed by the real Anthropic adapter over a fake SDK: returns queued
 * replies in order and records each Messages API request the adapter builds.
 */
export function fakeClient(replies: Anthropic.Message[]) {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const sdk = {
    messages: {
      create: async (params: Anthropic.MessageCreateParamsNonStreaming) => {
        // Snapshot: the caller mutates its messages array between attempts.
        requests.push(structuredClone(params));
        const next = replies.shift();
        if (!next) throw new Error("fakeClient: no more replies queued");
        return next;
      },
    },
  } as unknown as AnthropicMessages;
  return { client: createAnthropicClient(sdk), requests };
}
