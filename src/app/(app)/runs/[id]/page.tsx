import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth/session";
import { formatDateTime, formatKm } from "@/lib/format";
import { getRunStatus, getRunSummary } from "@/lib/runs/queries";
import { format, t } from "@/i18n";
import { RunMonitor } from "./run-monitor";

export const metadata: Metadata = { title: t.run.title };

export default function RunPage({ params }: PageProps<"/runs/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      }
    >
      <RunView params={params} />
    </Suspense>
  );
}

async function RunView({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const [run, status] = await Promise.all([getRunSummary(id), getRunStatus(id)]);
  if (!run || !status) notFound();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t.run.title}:{" "}
          <Link href={`/candidates/${run.candidate.id}`} className="hover:underline">
            {run.candidate.fullName}
          </Link>
        </h1>
        <p className="text-sm text-muted-foreground">
          {format(t.run.params, {
            job: run.params.desiredJob,
            city: run.params.searchCity,
            radius: formatKm(run.params.radiusKm),
            threshold: run.params.threshold,
          })}{" "}
          · {formatDateTime(run.createdAt)}
        </p>
      </div>
      <RunMonitor runId={run.id} candidateId={run.candidate.id} initial={status} />
    </div>
  );
}
