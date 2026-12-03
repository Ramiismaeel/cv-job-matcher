import "server-only";
import { runParamsSchema, type RunParams } from "@/lib/candidates/search-form";
import { readProfile, type CandidateProfile } from "@/lib/cv/profile-schema";
import { db } from "@/lib/db";
import type { JobSource } from "@/lib/jobs/types";
import type { MessagesClient } from "@/lib/llm/client";
import { FatalRunError } from "../engine";

/** Object storage for generated files (R2 in the app, a folder in scripts). */
export interface FileStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

/** What the step handlers need from the outside world (injected for tests and swaps). */
export interface StepDeps {
  client: MessagesClient;
  fastModel: string;
  writerModel: string;
  sources: () => JobSource[];
  storage: FileStorage;
  timeZone: string;
  now: () => Date;
}

export interface RunInput {
  runId: string;
  candidateId: string;
  params: RunParams;
  profile: CandidateProfile;
}

export async function loadRunInput(runId: string): Promise<RunInput> {
  const run = await db.searchRun.findUnique({
    where: { id: runId },
    select: { params: true, candidate: { select: { id: true, profile: true } } },
  });
  if (!run) throw new FatalRunError("Der Suchlauf wurde nicht gefunden.");
  const params = runParamsSchema.safeParse(run.params);
  if (!params.success) throw new FatalRunError("Die Suchparameter sind ungültig.");
  return {
    runId,
    candidateId: run.candidate.id,
    params: params.data,
    profile: readProfile(run.candidate.profile),
  };
}
