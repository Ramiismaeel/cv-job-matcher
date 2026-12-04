import "server-only";
import { env } from "@/env";
import { HttpError } from "@/lib/http-error";
import { applyExtractedProfile, getCandidate } from "@/lib/candidates/service";
import { llmClient } from "@/lib/llm/client";
import { LlmOutputError } from "@/lib/llm/structured";
import { usageRecorder } from "@/lib/llm/usage";
import { logger } from "@/lib/logger";
import { deleteObjects, getObjectBytes, getObjectRange } from "@/lib/r2";
import { extractProfileFromPdf } from "./extract";
import { CV_MAX_BYTES, hasPdfMagic } from "./pdf";
import type { CandidateProfile } from "./profile-schema";

/**
 * Verifies the uploaded CV (magic bytes, size) and extracts the profile with
 * the LLM. Idempotent: an already extracted candidate returns its profile.
 */
export async function extractCandidateProfile(candidateId: string): Promise<CandidateProfile> {
  const candidate = await getCandidate(candidateId);
  if (!candidate || !candidate.cvFileKey) throw new HttpError(404, "Kandidat nicht gefunden.");
  if (candidate.extractedAt) return candidate.profile;

  let head: Uint8Array;
  try {
    head = await getObjectRange(candidate.cvFileKey, 1024);
  } catch {
    throw new HttpError(409, "Die Datei wurde noch nicht hochgeladen.");
  }
  if (!hasPdfMagic(head)) {
    await deleteObjects([candidate.cvFileKey]);
    throw new HttpError(422, "Die Datei ist keine gültige PDF-Datei.");
  }

  const pdf = await getObjectBytes(candidate.cvFileKey);
  if (pdf.length > CV_MAX_BYTES) {
    await deleteObjects([candidate.cvFileKey]);
    throw new HttpError(413, "Die Datei ist größer als 10 MB.");
  }

  try {
    const { profile, costUsd } = await extractProfileFromPdf({
      client: llmClient(),
      model: env.CLAUDE_MODEL_FAST,
      pdf,
      onUsage: usageRecorder({ candidateId }),
    });
    await applyExtractedProfile(candidateId, profile);
    logger.info("cv_extracted", { candidateId, costUsd });
    return profile;
  } catch (error) {
    logger.error("cv_extraction_failed", { candidateId, error });
    if (error instanceof LlmOutputError) {
      throw new HttpError(
        502,
        error.kind === "refusal"
          ? "Der Lebenslauf konnte nicht verarbeitet werden."
          : "Die Daten konnten nicht zuverlässig ausgelesen werden. Bitte erneut versuchen.",
      );
    }
    throw error;
  }
}
