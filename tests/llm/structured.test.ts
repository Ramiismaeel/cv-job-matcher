import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { callStructured, LlmOutputError } from "@/lib/llm/structured";
import type { JsonRequest, LlmClient } from "@/lib/llm/types";
import { fakeClient, message } from "../helpers/fake-anthropic";

const schema = z.object({ title: z.string().min(3), count: z.number().int().max(5) });

function call(replies: ReturnType<typeof message>[], onUsage = vi.fn(async () => {})) {
  const fake = fakeClient(replies);
  const promise = callStructured({
    client: fake.client,
    model: "claude-haiku-5-5",
    purpose: "SCORE",
    schema,
    system: [{ text: "system" }],
    messages: [{ role: "user", content: "go" }],
    maxTokens: 1000,
    onUsage,
  });
  return { promise, requests: fake.requests, onUsage };
}

describe("callStructured", () => {
  it("returns validated data and sends a JSON-schema output format", async () => {
    const { promise, requests, onUsage } = call([message({ text: '{"title":"Hallo","count":2}' })]);
    const result = await promise;
    expect(result.data).toEqual({ title: "Hallo", count: 2 });
    expect(result.attempts).toBe(1);
    expect(result.costUsd).toBeCloseTo((1000 * 0.1 + 200 * 0.5) / 1e6, 8);
    expect(onUsage).toHaveBeenCalledTimes(1);
    const req = requests[0]!;
    expect(req.output_config?.format?.type).toBe("json_schema");
    expect(req.output_config?.effort).toBe("low");
    expect(req.thinking).toEqual({ type: "disabled" });
    expect(req).not.toHaveProperty("temperature");
    // The schema sent to the API has no unsupported string constraints.
    expect(JSON.stringify(req.output_config?.format)).not.toContain('"minLength":');
  });

  it("retries once with the validation errors, then succeeds", async () => {
    const { promise, requests, onUsage } = call([
      message({ text: '{"title":"Hi","count":9}' }),
      message({ text: '{"title":"Hallo","count":5}' }),
    ]);
    const result = await promise;
    expect(result.attempts).toBe(2);
    expect(onUsage).toHaveBeenCalledTimes(2);
    const retry = requests[1]!.messages;
    expect(retry).toHaveLength(3);
    expect(retry[1]).toEqual({ role: "assistant", content: '{"title":"Hi","count":9}' });
    expect(String(retry[2]!.content)).toMatch(/title/);
    expect(String(retry[2]!.content)).toMatch(/count/);
  });

  it("fails after a second invalid answer", async () => {
    const { promise } = call([message({ text: "not json" }), message({ text: "{}" })]);
    await expect(promise).rejects.toMatchObject({ kind: "invalid_output" });
  });

  it("treats truncated output as retryable", async () => {
    const { promise, requests } = call([
      message({ text: '{"title":"Hal', stop_reason: "max_tokens" }),
      message({ text: '{"title":"Hallo","count":1}' }),
    ]);
    await expect(promise).resolves.toMatchObject({ attempts: 2 });
    expect(String(requests[1]!.messages[2]!.content)).toMatch(/cut off/);
  });

  it("works with any LlmClient, not just Anthropic", async () => {
    const seen: JsonRequest[] = [];
    const client: LlmClient = {
      generateJson: async (request) => {
        seen.push(structuredClone({ ...request, schema: undefined }) as unknown as JsonRequest);
        return {
          text: seen.length === 1 ? '{"title":"Hi","count":1}' : '{"title":"Hallo","count":1}',
          stopReason: "complete",
          usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 },
        };
      },
      classifyError: () => undefined,
    };
    const result = await callStructured({
      client,
      model: "other-model",
      purpose: "SCORE",
      schema,
      system: [{ text: "system", cacheable: true }],
      messages: [{ role: "user", content: "go" }],
      maxTokens: 100,
      onUsage: async () => {},
    });
    expect(result).toMatchObject({ data: { title: "Hallo", count: 1 }, attempts: 2 });
    expect(seen[0]).toMatchObject({
      model: "other-model",
      purpose: "SCORE",
      system: [{ text: "system", cacheable: true }],
      maxTokens: 100,
    });
    // The retry is built from neutral messages too.
    expect(seen[1]!.messages.at(-2)).toEqual({
      role: "assistant",
      content: '{"title":"Hi","count":1}',
    });
    // Unknown model: priced at the fallback (most expensive) rate card, so the cost guard still works.
    expect(result.costUsd).toBeCloseTo((2 * (10 * 4 + 5 * 20)) / 1e6, 8);
  });

  it("throws a refusal error without retrying", async () => {
    const { promise, requests } = call([message({ text: "", stop_reason: "refusal" })]);
    await expect(promise).rejects.toBeInstanceOf(LlmOutputError);
    await expect(promise).rejects.toMatchObject({ kind: "refusal" });
    expect(requests).toHaveLength(1);
  });
});
