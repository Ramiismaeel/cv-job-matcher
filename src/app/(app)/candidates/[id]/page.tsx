import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth/session";
import { getCandidate } from "@/lib/candidates/service";
import {
  DEFAULT_APPLICATIONS,
  DEFAULT_RADIUS_KM,
  DEFAULT_THRESHOLD,
} from "@/lib/candidates/search-form";
import { t } from "@/i18n";
import { CandidateForm } from "./candidate-form";

export const metadata: Metadata = { title: t.candidate.title };

export default function CandidatePage({ params }: PageProps<"/candidates/[id]">) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t.candidate.title}</h1>
        <p className="text-sm text-muted-foreground">{t.candidate.description}</p>
      </div>
      <Suspense fallback={<FormSkeleton />}>
        <CandidateEditor params={params} />
      </Suspense>
    </div>
  );
}

async function CandidateEditor({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const candidate = await getCandidate(id);
  if (!candidate) notFound();
  // Upload finished but extraction did not: start over.
  if (!candidate.extractedAt) redirect("/candidates/new");

  const { profile } = candidate;
  const city = candidate.city ?? "";
  return (
    <CandidateForm
      suggestions={profile.desiredJobSuggestions}
      initial={{
        candidateId: candidate.id,
        fullName: candidate.fullName,
        street: candidate.street ?? "",
        postalCode: candidate.postalCode ?? "",
        city,
        email: candidate.email ?? "",
        phone: candidate.phone ?? "",
        desiredJob: profile.desiredJobSuggestions[0] ?? profile.currentTitle ?? "",
        applicationsWanted: DEFAULT_APPLICATIONS,
        searchCity: city,
        radiusKm: DEFAULT_RADIUS_KM,
        threshold: DEFAULT_THRESHOLD,
        skills: profile.skills,
        languages: profile.languages,
        summary: profile.summary,
      }}
    />
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-72 w-full rounded-xl" />
      <Skeleton className="h-56 w-full rounded-xl" />
      <Skeleton className="h-20 w-full rounded-xl" />
    </div>
  );
}
