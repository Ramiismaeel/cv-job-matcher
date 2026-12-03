"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { saveFormAndCreateRun } from "@/lib/candidates/service";
import { fieldErrors, searchFormSchema } from "@/lib/candidates/search-form";
import { logger } from "@/lib/logger";
import { deleteCandidateData } from "@/lib/retention/cleanup";
import { prismaRetentionStore, r2RetentionStorage } from "@/lib/retention/prisma-store";
import { t } from "@/i18n";

export interface StartSearchResult {
  error?: string;
  fieldErrors?: Record<string, string>;
}

/** Saves the edited candidate form and starts a search run (spec §5). */
export async function startSearchAction(input: unknown): Promise<StartSearchResult> {
  await requireSession();
  const parsed = searchFormSchema.safeParse(input);
  if (!parsed.success) {
    return { error: t.candidate.errors.invalid, fieldErrors: fieldErrors(parsed.error) };
  }
  let runId: string;
  try {
    ({ runId } = await saveFormAndCreateRun(parsed.data));
  } catch (error) {
    logger.error("start_search_failed", { candidateId: parsed.data.candidateId, error });
    return { error: t.candidate.errors.save };
  }
  logger.info("run_created", { candidateId: parsed.data.candidateId, runId });
  redirect(`/runs/${runId}`);
}

/** "Kandidat löschen": CV, profile, runs, letters and ZIPs (spec §11). */
export async function deleteCandidateAction(candidateId: string): Promise<{ error?: string }> {
  await requireSession();
  if (typeof candidateId !== "string" || candidateId.length > 64) {
    return { error: t.candidate.delete.failed };
  }
  try {
    await deleteCandidateData(prismaRetentionStore, r2RetentionStorage, candidateId);
  } catch (error) {
    logger.error("candidate_delete_failed", { candidateId, error });
    return { error: t.candidate.delete.failed };
  }
  logger.info("candidate_deleted", { candidateId });
  redirect("/?deleted=1");
}
