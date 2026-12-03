import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth/session";
import { formatKm } from "@/lib/format";
import { getRunSummary } from "@/lib/runs/queries";
import { t } from "@/i18n";

export const metadata: Metadata = { title: t.run.title };

export default function RunPage({ params }: PageProps<"/runs/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
      <RunView params={params} />
    </Suspense>
  );
}

async function RunView({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const run = await getRunSummary(id);
  if (!run) notFound();
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>
          {t.run.title}: {run.candidate.fullName}
        </CardTitle>
        <Badge variant="secondary">{t.run.status[run.status]}</Badge>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {run.params.desiredJob} · {run.params.searchCity} · {formatKm(run.params.radiusKm)}
      </CardContent>
    </Card>
  );
}
