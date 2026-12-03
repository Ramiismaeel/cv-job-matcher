import "server-only";
import { expandQueries } from "@/lib/matching/expand";
import { usageRecorder } from "@/lib/llm/usage";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import { loadRunInput, type StepDeps } from "./context";

/** EXPANDING: desired job + profile → 3–5 German search queries. */
export function expandingStep(deps: StepDeps): StepHandler {
  return async (ctx) => {
    if (!ctx.state.queries?.length) {
      const input = await loadRunInput(ctx.runId);
      await ctx.ensureCostBudget();
      ctx.state.queries = await expandQueries({
        client: deps.client,
        model: deps.fastModel,
        desiredJob: input.params.desiredJob,
        profile: input.profile,
        onUsage: usageRecorder({ runId: ctx.runId }),
      });
    }
    ctx.state.fetch = { queryIndex: 0, sourceIndex: 0, page: 1 };
    ctx.state.seenKeys = [];
    return {
      next: "FETCHING",
      detail: format(t.run.detail.queries, { queries: ctx.state.queries.join(", ") }),
    };
  };
}
