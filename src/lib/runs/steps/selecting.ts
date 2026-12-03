import "server-only";
import { db } from "@/lib/db";
import { selectMatches } from "@/lib/matching/select";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import { loadRunInput } from "./context";

/** SELECTING: best scores ≥ threshold, up to applicationsWanted (idempotent). */
export function selectingStep(): StepHandler {
  return async (ctx) => {
    const { params } = await loadRunInput(ctx.runId);
    const matches = await db.match.findMany({
      where: { runId: ctx.runId, scoredAt: { not: null } },
      select: { id: true, score: true, distanceKm: true },
    });
    const { selected, shortfall } = selectMatches(
      matches,
      params.threshold,
      params.applicationsWanted,
    );
    await db.$transaction([
      db.match.updateMany({
        where: { runId: ctx.runId },
        data: { selected: false, position: null },
      }),
      ...selected.map((m, i) =>
        db.match.update({ where: { id: m.id }, data: { selected: true, position: i + 1 } }),
      ),
    ]);
    ctx.state.shortfall = shortfall;
    return {
      next: "WRITING",
      detail: format(t.run.detail.selected, { count: selected.length }),
    };
  };
}
