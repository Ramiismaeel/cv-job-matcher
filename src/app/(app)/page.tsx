import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { env } from "@/env";
import { requireSession } from "@/lib/auth/session";
import { listCandidates } from "@/lib/candidates/service";
import { formatDate } from "@/lib/format";
import { format, t } from "@/i18n";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t.home.title}</h1>
        <Button asChild>
          <Link href="/candidates/new">
            <Plus aria-hidden />
            {t.nav.newCandidate}
          </Link>
        </Button>
      </div>
      <Suspense fallback={null}>
        <DeletedNotice searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <CandidateList />
      </Suspense>
    </div>
  );
}

async function DeletedNotice({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { deleted } = await searchParams;
  if (deleted !== "1") return null;
  return (
    <Alert>
      <AlertDescription>{t.candidate.delete.done}</AlertDescription>
    </Alert>
  );
}

function RetentionHint() {
  return (
    <p className="text-xs text-muted-foreground">
      {format(t.home.retention, { days: env.RETENTION_DAYS })}
    </p>
  );
}

async function CandidateList() {
  await connection();
  await requireSession();
  const candidates = await listCandidates();

  if (candidates.length === 0) {
    return (
      <>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center text-sm text-muted-foreground">
            <p>{t.home.empty}</p>
            <Button asChild>
              <Link href="/candidates/new">
                <Plus aria-hidden />
                {t.nav.newCandidate}
              </Link>
            </Button>
          </CardContent>
        </Card>
        <RetentionHint />
      </>
    );
  }

  return (
    <>
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.home.columns.name}</TableHead>
              <TableHead>{t.home.columns.city}</TableHead>
              <TableHead>{t.home.columns.created}</TableHead>
              <TableHead className="text-right">{t.home.columns.runs}</TableHead>
              <TableHead>{t.home.columns.lastRun}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {candidates.map((candidate) => {
              const lastRun = candidate.runs[0];
              return (
                <TableRow key={candidate.id}>
                  <TableCell className="font-medium">
                    <Link href={`/candidates/${candidate.id}`} className="hover:underline">
                      {candidate.fullName || "—"}
                    </Link>
                  </TableCell>
                  <TableCell>{candidate.city ?? "–"}</TableCell>
                  <TableCell>{formatDate(candidate.createdAt)}</TableCell>
                  <TableCell className="text-right">{candidate._count.runs}</TableCell>
                  <TableCell>
                    {lastRun ? (
                      <Link href={`/runs/${lastRun.id}`}>
                        <Badge variant="secondary">{t.run.status[lastRun.status]}</Badge>
                      </Link>
                    ) : (
                      t.home.noRuns
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      <RetentionHint />
    </>
  );
}
