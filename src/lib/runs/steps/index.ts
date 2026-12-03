import "server-only";
import type { StepHandlers } from "../engine";
import type { StepDeps } from "./context";
import { enrichingStep } from "./enriching";
import { expandingStep } from "./expanding";
import { fetchingStep } from "./fetching";
import { packagingStep } from "./packaging";
import { prefilteringStep } from "./prefiltering";
import { scoringStep } from "./scoring";
import { selectingStep } from "./selecting";
import { writingStep } from "./writing";

export function createSteps(deps: StepDeps): StepHandlers {
  return {
    QUEUED: async () => ({ next: "EXPANDING" }),
    EXPANDING: expandingStep(deps),
    FETCHING: fetchingStep(deps),
    PREFILTERING: prefilteringStep(),
    ENRICHING: enrichingStep(deps),
    SCORING: scoringStep(deps),
    SELECTING: selectingStep(),
    WRITING: writingStep(deps),
    PACKAGING: packagingStep(deps),
  };
}
