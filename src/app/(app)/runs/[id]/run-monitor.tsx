"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ApiError, fetchJson } from "@/lib/client/fetch-json";
import { formatUsd } from "@/lib/format";
import type { RunStatusSnapshot } from "@/lib/runs/queries";
import { t } from "@/i18n";
import { RunResults } from "./run-results";

const POLL_MS = 2_000;
const LOCKED_RETRY_MS = 3_000;
const ERROR_RETRY_MS = [3_000, 6_000, 12_000, 20_000] as const;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/**
 * Drives the run while the page is open (spec §6): polls the status every ~2 s
 * and calls `tick` back to back while the run is active. Closing the page pauses
 * the run; reopening resumes it.
 */
export function RunMonitor({
  runId,
  candidateId,
  initial,
}: {
  runId: string;
  candidateId: string;
  initial: RunStatusSnapshot;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["run", runId] as const;
  const [connectionLost, setConnectionLost] = useState(false);

  const { data: run } = useQuery({
    queryKey,
    queryFn: () => fetchJson<RunStatusSnapshot>(`/api/runs/${runId}`),
    initialData: initial,
    refetchInterval: (query) => (query.state.data?.active ? POLL_MS : false),
  });

  const active = run.active;
  const keyRef = useRef(queryKey);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;

    void (async () => {
      let failures = 0;
      while (!signal.aborted) {
        try {
          const snapshot = await fetchJson<RunStatusSnapshot & { worked: boolean }>(
            `/api/runs/${runId}/tick`,
            { method: "POST", signal },
          );
          failures = 0;
          setConnectionLost(false);
          queryClient.setQueryData(keyRef.current, snapshot);
          if (!snapshot.active) return;
          // Nothing to do yet (server-side retry delay): don't hammer the endpoint.
          if (!snapshot.worked) await sleep(POLL_MS, signal);
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof ApiError && error.status === 409) {
            // Another tab/tick holds the lock: wait, the poll keeps the view fresh.
            await sleep(LOCKED_RETRY_MS, signal);
            continue;
          }
          if (error instanceof ApiError && error.status === 404) return;
          setConnectionLost(true);
          const wait = ERROR_RETRY_MS[Math.min(failures, ERROR_RETRY_MS.length - 1)] ?? 20_000;
          failures++;
          await sleep(wait, signal);
        }
      }
    })();

    return () => controller.abort();
  }, [active, runId, queryClient]);

  async function cancel() {
    try {
      const snapshot = await fetchJson<RunStatusSnapshot>(`/api/runs/${runId}/cancel`, {
        method: "POST",
      });
      queryClient.setQueryData(keyRef.current, snapshot);
      toast.success(t.run.cancelled);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t.common.error);
    }
  }

  const reviewReached =
    run.status === "REVIEW" || run.status === "PACKAGING" || run.status === "DONE";

  return (
    <div className="space-y-6">
      {active ? (
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                {t.run.status[run.status]}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">
                  {t.run.cost}: {formatUsd(run.costUsd)}
                </span>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm">
                      {t.run.cancel}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t.run.cancelConfirm}</AlertDialogTitle>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t.common.back}</AlertDialogCancel>
                      <AlertDialogAction onClick={cancel}>{t.run.cancel}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
            <Progress value={run.progress} aria-label={t.run.progress} />
            <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
              {connectionLost ? t.run.errors.connection : run.stepDetail}
            </p>
            <p className="text-xs text-muted-foreground">{t.run.pausedHint}</p>
          </CardContent>
        </Card>
      ) : null}

      {run.status === "FAILED" ? (
        <Alert variant="destructive">
          <AlertTitle>{t.run.status.FAILED}</AlertTitle>
          <AlertDescription>
            <p>{run.error ?? t.common.error}</p>
            <Link href={`/candidates/${candidateId}`} className="mt-2 inline-block underline">
              {t.run.newSearch}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      {run.status === "CANCELLED" ? (
        <Alert>
          <AlertTitle>{t.run.status.CANCELLED}</AlertTitle>
          <AlertDescription>
            <Link href={`/candidates/${candidateId}`} className="underline">
              {t.run.newSearch}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      {reviewReached ? (
        <>
          <Badge variant="secondary">{t.run.status[run.status]}</Badge>
          {run.status === "DONE" ? (
            <Alert>
              <AlertTitle>{t.package.ready}</AlertTitle>
              <AlertDescription>{t.package.reopenHint}</AlertDescription>
            </Alert>
          ) : null}
          {run.status === "REVIEW" && run.stepDetail ? (
            // Set by the engine when packaging failed and the run went back to review.
            <Alert variant="destructive">
              <AlertTitle>{t.package.errors.failedTitle}</AlertTitle>
              <AlertDescription>{run.stepDetail}</AlertDescription>
            </Alert>
          ) : null}
          <RunResults runId={runId} status={run.status} />
        </>
      ) : null}
    </div>
  );
}
