import "server-only";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http-error";
import { compareMatches } from "@/lib/matching/select";
import { t } from "@/i18n";

/**
 * Operator adds or removes a job during REVIEW (spec §6 step 6, §7.3).
 * Positions are renumbered by score so the list stays ordered.
 */
export async function setMatchSelected(runId: string, matchId: string, selected: boolean) {
  await db.$transaction(async (tx) => {
    const run = await tx.searchRun.findUnique({ where: { id: runId }, select: { status: true } });
    if (!run) throw new HttpError(404, t.run.errors.notFound);
    if (run.status !== "REVIEW") throw new HttpError(409, t.run.errors.notInReview);
    const match = await tx.match.findFirst({
      where: { id: matchId, runId, scoredAt: { not: null }, score: { not: null } },
      select: { id: true },
    });
    if (!match) throw new HttpError(404, t.run.errors.notFound);
    await tx.match.update({ where: { id: matchId }, data: { selected } });

    const chosen = await tx.match.findMany({
      where: { runId, selected: true },
      select: { id: true, score: true, distanceKm: true },
    });
    chosen.sort(compareMatches);
    await tx.match.updateMany({ where: { runId, selected: false }, data: { position: null } });
    for (const [i, m] of chosen.entries()) {
      await tx.match.update({ where: { id: m.id }, data: { position: i + 1 } });
    }
  });
}
