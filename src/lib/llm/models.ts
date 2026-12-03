import type Anthropic from "@anthropic-ai/sdk";

export type LlmPurpose = "CV_EXTRACT" | "QUERY_EXPAND" | "SCORE" | "LETTER";

type RequestTuning = Pick<Anthropic.MessageCreateParamsNonStreaming, "thinking" | "output_config">;

/**
 * Per-purpose request tuning. The current models reject `temperature` (spec asked
 * for 0 on scoring), so consistency comes from structured output plus thinking off
 * and low effort for the mechanical tasks. The letter gets adaptive thinking at
 * medium effort: it is the quality-critical output.
 *
 * Model rules: Haiku 5.5 accepts thinking `disabled` at effort ≤ high. Sonnet 5.5
 * rejects `disabled` but accepts `between_tools` (thinking off) at effort ≤ high.
 * Opus 5.5 cannot turn thinking off, so low effort is the only lever.
 */
export function tuningFor(model: string, purpose: LlmPurpose): RequestTuning {
  const wantsThinking = purpose === "LETTER";
  const effort = purpose === "LETTER" ? "medium" : "low";

  if (wantsThinking) {
    return { thinking: { type: "adaptive" }, output_config: { effort } };
  }
  if (model.startsWith("claude-sonnet-5-5")) {
    return { thinking: { type: "between_tools" }, output_config: { effort } };
  }
  if (model.startsWith("claude-opus-5-5") || model.startsWith("claude-fable")) {
    return { output_config: { effort } };
  }
  return { thinking: { type: "disabled" }, output_config: { effort } };
}
