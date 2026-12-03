import "server-only";
import { runParamsSchema } from "@/lib/candidates/search-form";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http-error";
import { readLetter } from "@/lib/letters/content";
import { t } from "@/i18n";
import type { PackageInput, PackageRow } from "./types";

/** Selected jobs that still lack a usable letter (blocks "ZIP erstellen"). */
export async function selectedWithoutLetter(runId: string): Promise<number> {
  const selected = await db.match.findMany({
    where: { runId, selected: true },
    select: { letter: { select: { content: true } } },
  });
  return selected.filter((m) => !m.letter || !readLetter(m.letter.content)).length;
}

/** Everything the package needs, from the DB. */
export async function loadPackageInput(runId: string, timeZone: string): Promise<PackageInput> {
  const run = await db.searchRun.findUnique({
    where: { id: runId },
    select: {
      params: true,
      createdAt: true,
      candidate: {
        select: {
          fullName: true,
          street: true,
          postalCode: true,
          city: true,
          phone: true,
          email: true,
        },
      },
      matches: {
        where: { selected: true },
        orderBy: { position: "asc" },
        include: { job: true, letter: true },
      },
    },
  });
  if (!run) throw new HttpError(404, t.run.errors.notFound);
  const params = runParamsSchema.parse(run.params);
  const rows: PackageRow[] = run.matches.map((m, i) => {
    const letter = m.letter ? readLetter(m.letter.content) : null;
    if (!letter) throw new HttpError(409, t.package.errors.missingLetters);
    return {
      position: i + 1,
      title: m.job.title,
      company: m.job.company,
      street: m.job.street,
      postalCode: m.job.postalCode,
      city: m.job.city,
      distanceKm: m.distanceKm,
      score: m.score,
      applyType: m.job.applyType,
      applyUrl: m.job.applyUrl,
      applyEmail: m.job.applyEmail,
      contactPerson: m.job.contactPerson,
      referenceNumber: m.job.referenceNumber,
      letter,
    };
  });
  return { candidate: run.candidate, params, rows, createdAt: run.createdAt, timeZone };
}

/** Operator clicks "ZIP erstellen": REVIEW → PACKAGING (atomic), after checks. */
export async function requestPackaging(runId: string): Promise<void> {
  const run = await db.searchRun.findUnique({ where: { id: runId }, select: { status: true } });
  if (!run) throw new HttpError(404, t.run.errors.notFound);
  if (run.status !== "REVIEW") throw new HttpError(409, t.run.errors.notInReview);
  const selected = await db.match.count({ where: { runId, selected: true } });
  if (selected === 0) throw new HttpError(409, t.package.errors.nothingSelected);
  if ((await selectedWithoutLetter(runId)) > 0) {
    throw new HttpError(409, t.package.errors.missingLetters);
  }
  const { count } = await db.searchRun.updateMany({
    where: { id: runId, status: "REVIEW" },
    data: { status: "PACKAGING", progress: 0, stepDetail: "", error: null, state: {} },
  });
  if (count === 0) throw new HttpError(409, t.run.errors.notInReview);
}

/** DONE → REVIEW, to change letters after a download. The next ZIP replaces the old one. */
export async function reopenReview(runId: string): Promise<void> {
  const { count } = await db.searchRun.updateMany({
    where: { id: runId, status: "DONE" },
    data: { status: "REVIEW", finishedAt: null, progress: 100 },
  });
  if (count === 0) throw new HttpError(409, t.package.errors.notDone);
}
