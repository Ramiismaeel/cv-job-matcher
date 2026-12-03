/**
 * Claude prices in USD per million tokens. Update here when prices change.
 * Source: Anthropic pricing (cache reads ≈0.1× input, 5-minute cache writes 1.25× input,
 * except where Anthropic lists explicit values).
 *
 * Some models have a second rate card for long prompts; `longPrompt` applies when
 * the prompt (input + cache read + cache write tokens) exceeds `thresholdTokens`.
 */
export interface Rates {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ModelPricing extends Rates {
  longPrompt?: Rates & { thresholdTokens: number };
}

export const PRICING: Record<string, ModelPricing> = {
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
    longPrompt: {
      thresholdTokens: 100_000,
      input: 0.5,
      output: 2.5,
      cacheRead: 0.05,
      cacheWrite: 0.625,
    },
  },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
};

/** Unknown models are priced at the most expensive known card, so the cost guard errs on the safe side. */
const FALLBACK: ModelPricing = { input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 };

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export function isKnownModel(model: string): boolean {
  return model in PRICING;
}

export function computeCostUsd(model: string, usage: TokenUsage): number {
  const pricing = PRICING[model] ?? FALLBACK;
  const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  const rates: Rates =
    pricing.longPrompt && promptTokens > pricing.longPrompt.thresholdTokens
      ? pricing.longPrompt
      : pricing;
  const cost =
    (usage.inputTokens * rates.input +
      usage.outputTokens * rates.output +
      usage.cacheReadTokens * rates.cacheRead +
      usage.cacheWriteTokens * rates.cacheWrite) /
    1_000_000;
  // Store with micro-dollar precision (matches the Decimal(12, 6) columns).
  return Math.round(cost * 1_000_000) / 1_000_000;
}
