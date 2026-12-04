import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { readProfile, type CandidateProfile } from "@/lib/cv/profile-schema";
import type { RunParams, SearchFormValues } from "./search-form";

export function cvKeyFor(candidateId: string): string {
  return `cvs/${candidateId}/${randomUUID()}.pdf`;
}

/** Creates the (empty) candidate an upload belongs to, and reserves its CV object key. */
export async function createCandidateForUpload(): Promise<{ id: string; cvFileKey: string }> {
  const candidate = await db.candidate.create({ data: {} });
  const cvFileKey = cvKeyFor(candidate.id);
  await db.candidate.update({ where: { id: candidate.id }, data: { cvFileKey } });
  return { id: candidate.id, cvFileKey };
}

export async function getCandidate(id: string) {
  const candidate = await db.candidate.findUnique({ where: { id } });
  if (!candidate) return null;
  return { ...candidate, profile: readProfile(candidate.profile) };
}

export async function listCandidates() {
  return db.candidate.findMany({
    where: { extractedAt: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      fullName: true,
      city: true,
      createdAt: true,
      runs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, status: true, createdAt: true },
      },
      _count: { select: { runs: true } },
    },
  });
}

/** Store the extracted profile and copy the contact fields onto the candidate. */
export async function applyExtractedProfile(id: string, profile: CandidateProfile): Promise<void> {
  await db.candidate.update({
    where: { id },
    data: {
      profile: profile as unknown as Prisma.InputJsonValue,
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      street: profile.address.street,
      postalCode: profile.address.postalCode,
      city: profile.address.city,
      extractedAt: new Date(),
    },
  });
}

/** Save the edited form onto the candidate and create a queued SearchRun. */
export async function saveFormAndCreateRun(values: SearchFormValues): Promise<{ runId: string }> {
  return db.$transaction(async (tx) => {
    const current = await tx.candidate.findUnique({ where: { id: values.candidateId } });
    if (!current) throw new Error("candidate_not_found");
    const profile = readProfile(current.profile);
    const updated: CandidateProfile = {
      ...profile,
      fullName: values.fullName,
      email: values.email || null,
      phone: values.phone || null,
      address: {
        street: values.street || null,
        postalCode: values.postalCode || null,
        city: values.city,
      },
      skills: values.skills,
      languages: values.languages,
      summary: values.summary,
    };
    await tx.candidate.update({
      where: { id: values.candidateId },
      data: {
        fullName: values.fullName,
        email: values.email || null,
        phone: values.phone || null,
        street: values.street || null,
        postalCode: values.postalCode || null,
        city: values.city,
        profile: updated as unknown as Prisma.InputJsonValue,
      },
    });
    const params: RunParams = {
      desiredJob: values.desiredJob,
      searchCity: values.searchCity,
      radiusKm: values.radiusKm,
      applicationsWanted: values.applicationsWanted,
      threshold: values.threshold,
    };
    const run = await tx.searchRun.create({
      data: { candidateId: values.candidateId, params, stepDetail: "" },
    });
    return { runId: run.id };
  });
}

/** Earlier runs of a candidate, newest first (candidate page). */
export async function listRunsForCandidate(candidateId: string) {
  const runs = await db.searchRun.findMany({
    where: { candidateId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, status: true, params: true, createdAt: true },
  });
  return runs.map((run) => {
    const params = run.params as {
      desiredJob?: unknown;
      searchCity?: unknown;
      radiusKm?: unknown;
    } | null;
    return {
      id: run.id,
      status: run.status,
      createdAt: run.createdAt,
      desiredJob: typeof params?.desiredJob === "string" ? params.desiredJob : "",
      searchCity: typeof params?.searchCity === "string" ? params.searchCity : "",
      radiusKm: typeof params?.radiusKm === "number" ? params.radiusKm : 0,
    };
  });
}
