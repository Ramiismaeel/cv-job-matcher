import "server-only";
import { db } from "@/lib/db";
import { runParamsSchema } from "@/lib/candidates/search-form";

export async function getRunSummary(id: string) {
  const run = await db.searchRun.findUnique({
    where: { id },
    include: { candidate: { select: { id: true, fullName: true } } },
  });
  if (!run) return null;
  return {
    ...run,
    params: runParamsSchema.parse(run.params),
    costUsd: Number(run.costUsd),
  };
}
