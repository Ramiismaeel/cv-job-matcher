import { NextResponse } from "next/server";
import { env } from "@/env";
import { apiHandler, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { updateLetter, writeLetterForMatch } from "@/lib/letters/service";
import { llmClientForRunner } from "@/lib/llm/client";
import { fatalLlmMessage } from "@/lib/runs/runner";
import { format, t } from "@/i18n";

/** Regenerating a letter calls the LLM (Claude: with thinking) inside the request. */
export const maxDuration = 60;

type Ctx = RouteContext<"/api/runs/[id]/matches/[matchId]/letter">;

/** Save the operator's edit (subject + paragraphs) → editedByUser = true. */
export const PUT = apiHandler<Ctx>("letter_update", async (request, ctx) => {
  const { id, matchId } = await ctx.params;
  const content = await updateLetter(id, matchId, await request.json());
  return NextResponse.json({ content, editedByUser: true });
});

/** "Neu generieren" (and first generation after adding a job in the review). */
export const POST = apiHandler<Ctx>("letter_regenerate", async (_request, ctx) => {
  const { id, matchId } = await ctx.params;
  const run = await db.searchRun.findUnique({
    where: { id },
    select: { status: true, costUsd: true },
  });
  if (!run) throw new HttpError(404, t.run.errors.notFound);
  if (run.status !== "REVIEW") throw new HttpError(409, t.run.errors.notInReview);
  if (Number(run.costUsd) >= env.MAX_COST_PER_RUN_USD) {
    throw new HttpError(
      409,
      format(t.run.errors.costLimit, { limit: env.MAX_COST_PER_RUN_USD.toFixed(2) }),
    );
  }
  const match = await db.match.findFirst({
    where: { id: matchId, runId: id, selected: true },
    select: { id: true },
  });
  if (!match) throw new HttpError(404, t.run.errors.notFound);
  try {
    const content = await writeLetterForMatch({
      client: llmClientForRunner(),
      model: env.CLAUDE_MODEL_WRITER,
      runId: id,
      matchId,
    });
    return NextResponse.json({ content, editedByUser: false });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const fatal = fatalLlmMessage(error);
    throw new HttpError(502, fatal ?? t.letters.errors.failed);
  }
});
