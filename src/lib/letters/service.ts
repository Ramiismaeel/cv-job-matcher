import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { runParamsSchema } from "@/lib/candidates/search-form";
import { readProfile } from "@/lib/cv/profile-schema";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http-error";
import type { MessagesClient } from "@/lib/llm/client";
import { usageRecorder } from "@/lib/llm/usage";
import { t } from "@/i18n";
import { letterEditSchema, readLetter, type LetterContent } from "./content";
import { generateLetter } from "./generate";

/** Generate (or regenerate) the Anschreiben of one match and store it. */
export async function writeLetterForMatch(params: {
  client: MessagesClient;
  model: string;
  runId: string;
  matchId: string;
}): Promise<LetterContent> {
  const match = await db.match.findFirst({
    where: { id: params.matchId, runId: params.runId },
    include: {
      job: true,
      run: { select: { params: true, candidate: { select: { fullName: true, profile: true } } } },
    },
  });
  if (!match) throw new HttpError(404, t.run.errors.notFound);
  const runParams = runParamsSchema.parse(match.run.params);
  const { content } = await generateLetter({
    client: params.client,
    model: params.model,
    profile: readProfile(match.run.candidate.profile),
    candidateName: match.run.candidate.fullName,
    desiredJob: runParams.desiredJob,
    job: {
      title: match.job.title,
      company: match.job.company,
      city: match.job.city,
      description: match.job.description,
      contactPerson: match.job.contactPerson,
      referenceNumber: match.job.referenceNumber,
    },
    analysis: {
      mustHaveSkillsFound: match.mustHaveSkillsFound,
      missingSkills: match.missingSkills,
      reasons: match.reasons,
    },
    onUsage: usageRecorder({ runId: params.runId }),
  });
  const json = content as Prisma.InputJsonValue;
  await db.letter.upsert({
    where: { matchId: match.id },
    create: { matchId: match.id, content: json },
    update: { content: json, editedByUser: false, pdfFileKey: null },
  });
  return content;
}

/** Operator edit in the review (subject + paragraphs). Marks the letter as edited. */
export async function updateLetter(runId: string, matchId: string, input: unknown) {
  const edit = letterEditSchema.parse(input);
  const letter = await db.letter.findFirst({
    where: { matchId, match: { runId } },
    include: { match: { select: { run: { select: { status: true } } } } },
  });
  if (!letter) throw new HttpError(404, t.letters.errors.notFound);
  if (letter.match.run.status !== "REVIEW") throw new HttpError(409, t.run.errors.notInReview);
  const current = readLetter(letter.content);
  if (!current) throw new HttpError(409, t.letters.errors.corrupt);
  const content: LetterContent = { ...current, subject: edit.subject, paragraphs: edit.paragraphs };
  await db.letter.update({
    where: { id: letter.id },
    data: { content: content as Prisma.InputJsonValue, editedByUser: true, pdfFileKey: null },
  });
  return content;
}
