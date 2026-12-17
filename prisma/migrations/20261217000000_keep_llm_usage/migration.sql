-- Keep usage rows (ids, model, token counts, cost; no personal data) when a run or candidate
-- is deleted, so the usage totals in the header stay complete.
ALTER TABLE "LlmUsage" DROP CONSTRAINT "LlmUsage_runId_fkey";
ALTER TABLE "LlmUsage" DROP CONSTRAINT "LlmUsage_candidateId_fkey";
ALTER TABLE "LlmUsage" ADD CONSTRAINT "LlmUsage_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SearchRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LlmUsage" ADD CONSTRAINT "LlmUsage_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
