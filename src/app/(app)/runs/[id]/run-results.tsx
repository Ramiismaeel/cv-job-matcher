"use client";

import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  Minus,
  Package,
  Pencil,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScoreBadge } from "@/components/score-badge";
import { fetchJson } from "@/lib/client/fetch-json";
import { attributionFor } from "@/lib/jobs/attribution";
import { appliesByEmail, groupByApplyRoute } from "@/lib/runs/apply-groups";
import { formatKm, formatUsd } from "@/lib/format";
import type { RunStatus } from "@/generated/prisma/enums";
import type { MatchRow, RunResults as Results, RunStatusSnapshot } from "@/lib/runs/queries";
import { format, t } from "@/i18n";
import { LetterPanel } from "./letter-panel";

const r = t.run.results;

function ApplyLink({ job }: { job: MatchRow["job"] }) {
  const label = r.applyType[job.applyType];
  if (appliesByEmail(job)) {
    return (
      <a
        href={`mailto:${job.applyEmail}`}
        className="inline-flex max-w-60 items-start gap-1 break-all whitespace-normal underline"
      >
        <Mail className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {job.applyEmail}
      </a>
    );
  }
  if (job.applyUrl) {
    return (
      <a
        href={job.applyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 underline"
      >
        <ExternalLink className="size-3.5" aria-hidden />
        {label}
      </a>
    );
  }
  return <span>{label}</span>;
}

function TagList({ label, items, tone }: { label: string; items: string[]; tone?: "bad" }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item}
            className={
              tone === "bad"
                ? "rounded bg-red-50 px-2 py-0.5 text-xs text-red-900"
                : "rounded bg-muted px-2 py-0.5 text-xs"
            }
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MatchDetails({ match }: { match: MatchRow }) {
  return (
    <div className="grid gap-4 py-2 md:grid-cols-[2fr_1fr]">
      <div className="space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{r.reasons}</p>
          <p className="text-sm whitespace-pre-line">{match.reasons}</p>
        </div>
        <TagList label={r.strengths} items={match.mustHaveSkillsFound} />
        <TagList label={r.missing} items={match.missingSkills} tone="bad" />
        <TagList label={r.blockers} items={match.hardBlockers} tone="bad" />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 self-start text-sm">
        {appliesByEmail(match.job) ? (
          <>
            <dt className="text-muted-foreground">{r.applyEmail}</dt>
            <dd className="break-all">
              <a href={`mailto:${match.job.applyEmail}`} className="underline">
                {match.job.applyEmail}
              </a>
            </dd>
          </>
        ) : null}
        {match.subScores
          ? (Object.keys(r.subScores) as (keyof typeof r.subScores)[]).map((key) => (
              <Fragment key={key}>
                <dt className="text-muted-foreground">{r.subScores[key]}</dt>
                <dd className="tabular-nums">{match.subScores?.[key] ?? "–"}</dd>
              </Fragment>
            ))
          : null}
        {match.germanLevelRequired ? (
          <>
            <dt className="text-muted-foreground">{r.germanLevel}</dt>
            <dd>{match.germanLevelRequired}</dd>
          </>
        ) : null}
        {match.job.referenceNumber ? (
          <>
            <dt className="text-muted-foreground">Referenz</dt>
            <dd className="break-all">{match.job.referenceNumber}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

function MatchTable({
  rows,
  numbered,
  action,
  extra,
  open: controlledOpen,
  onToggle,
}: {
  rows: MatchRow[];
  numbered: boolean;
  action?: (match: MatchRow) => React.ReactNode;
  /** Rendered under the details of an expanded row (the letter panel). */
  extra?: (match: MatchRow) => React.ReactNode;
  /** Controlled expansion (optional); otherwise the table keeps its own state. */
  open?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
}) {
  const [ownOpen, setOwnOpen] = useState<Set<string>>(new Set());
  const open = controlledOpen ?? ownOpen;
  const toggle =
    onToggle ??
    ((id: string) =>
      setOwnOpen((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }));
  const columns = 8;
  // Direct e-mail applications first, then portals and links; each group keeps its order.
  const groups = groupByApplyRoute(rows);
  const sections =
    groups.email.length > 0
      ? [
          {
            key: "email",
            title: format(r.groups.email, { count: groups.email.length }),
            rows: groups.email,
          },
          {
            key: "other",
            title: format(r.groups.other, { count: groups.other.length }),
            rows: groups.other,
          },
        ].filter((section) => section.rows.length > 0)
      : [{ key: "other", title: null, rows }];

  return (
    <>
      <p className="text-xs text-muted-foreground sm:hidden">{r.scrollHint}</p>
      {/* A minimum width keeps the columns readable: on a phone the table scrolls sideways. */}
      <Table className="min-w-3xl">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">{numbered ? r.columns.position : ""}</TableHead>
            <TableHead>{r.columns.title}</TableHead>
            <TableHead>{r.columns.company}</TableHead>
            <TableHead>{r.columns.city}</TableHead>
            <TableHead className="text-right">{r.columns.distance}</TableHead>
            <TableHead>{r.columns.score}</TableHead>
            <TableHead>{r.columns.apply}</TableHead>
            <TableHead className="text-right">{r.columns.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sections.map((section) => (
            <Fragment key={section.key}>
              {section.title ? (
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={columns} className="p-0">
                    <div className="sticky left-0 w-[100cqw] px-2 py-1.5 text-xs font-medium text-muted-foreground">
                      {section.title}
                    </div>
                  </TableCell>
                </TableRow>
              ) : null}
              {section.rows.map((match, index) => {
                const expanded = open.has(match.id);
                return (
                  <Fragment key={match.id}>
                    <TableRow>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {numbered ? (match.position ?? index + 1) : ""}
                      </TableCell>
                      <TableCell className="max-w-72 font-medium whitespace-normal">
                        {match.job.title}
                        <SourceCredit source={match.job.source} />
                        {extra && match.selected && !match.letter ? (
                          <span className="mt-1 block text-xs font-normal text-amber-700">
                            {t.letters.missing}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-56 whitespace-normal">
                        {match.job.company}
                      </TableCell>
                      <TableCell>{match.job.city}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatKm(match.distanceKm)}
                      </TableCell>
                      <TableCell>
                        <ScoreBadge score={match.score} />
                      </TableCell>
                      <TableCell>
                        <ApplyLink job={match.job} />
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggle(match.id)}
                          aria-expanded={expanded}
                        >
                          {expanded ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                          {r.details}
                        </Button>
                        {action?.(match)}
                      </TableCell>
                    </TableRow>
                    {expanded ? (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={columns} className="p-0 whitespace-normal">
                          {/* Pinned to the visible width so details and letter are readable
                        without scrolling sideways when the table is wider than the screen. */}
                          <div className="sticky left-0 w-[100cqw] space-y-4 p-2">
                            <MatchDetails match={match} />
                            {extra?.(match)}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** Credit line for jobs from sources whose terms ask for one. */
function SourceCredit({ source }: { source: string }) {
  const credit = attributionFor(source);
  if (!credit) return null;
  return (
    <a
      href={credit.url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-0.5 block text-xs font-normal text-muted-foreground hover:underline"
    >
      {credit.label}
    </a>
  );
}

function PackageActions({
  runId,
  status,
  missingLetters,
  selectedCount,
}: {
  runId: string;
  status: RunStatus;
  missingLetters: number;
  selectedCount: number;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (action: "package" | "reopen") =>
      fetchJson<RunStatusSnapshot>(`/api/runs/${runId}/${action}`, { method: "POST" }),
    // The run monitor picks up the new status and drives the packaging ticks.
    onSuccess: (snapshot) => queryClient.setQueryData(["run", runId], snapshot),
    onError: (error) => toast.error(error instanceof Error ? error.message : t.common.error),
  });

  if (status === "DONE") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild>
          <a href={`/api/runs/${runId}/download`}>
            <Download aria-hidden />
            {t.package.download}
          </a>
        </Button>
        <Button
          variant="outline"
          disabled={change.isPending}
          onClick={() => change.mutate("reopen")}
        >
          <Pencil aria-hidden />
          {t.package.reopen}
        </Button>
      </div>
    );
  }
  if (status === "PACKAGING") {
    return (
      <Button disabled>
        <Loader2 className="animate-spin" aria-hidden />
        {t.package.creating}
      </Button>
    );
  }
  if (status !== "REVIEW") return null;
  const blocked = missingLetters > 0 || selectedCount === 0;
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button disabled={blocked || change.isPending} onClick={() => change.mutate("package")}>
        {change.isPending ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <Package aria-hidden />
        )}
        {t.package.create}
      </Button>
      {missingLetters > 0 ? (
        <span className="text-xs text-amber-700">
          {format(t.package.missingHint, { count: missingLetters })}
        </span>
      ) : null}
    </div>
  );
}

export function RunResults({ runId, status }: { runId: string; status: RunStatus }) {
  const editable = status === "REVIEW";
  const queryClient = useQueryClient();
  const queryKey = ["run-results", runId] as const;
  const { data, isPending, isError } = useQuery({
    queryKey,
    queryFn: () => fetchJson<Results>(`/api/runs/${runId}/results`),
  });

  const [generating, setGenerating] = useState<Set<string>>(new Set());
  const [openSelected, setOpenSelected] = useState<Set<string>>(new Set());
  const toggleOpen = (id: string) =>
    setOpenSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  async function generateLetter(matchId: string) {
    setGenerating((s) => new Set(s).add(matchId));
    try {
      await fetchJson(`/api/runs/${runId}/matches/${matchId}/letter`, { method: "POST" });
      toast.success(t.letters.regenerated);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t.letters.errors.failed);
    } finally {
      setGenerating((s) => {
        const next = new Set(s);
        next.delete(matchId);
        return next;
      });
      await refresh();
    }
  }

  const toggleSelected = useMutation({
    mutationFn: ({ matchId, selected }: { matchId: string; selected: boolean }) =>
      fetchJson(`/api/runs/${runId}/matches/${matchId}`, {
        method: "PATCH",
        body: JSON.stringify({ selected }),
      }),
    onSuccess: async (_data, { matchId, selected }) => {
      await refresh();
      // A job added by hand needs its Anschreiben: write it right away.
      if (selected) {
        setOpenSelected((current) => new Set(current).add(matchId));
        const row = data?.additional.find((m) => m.id === matchId);
        if (!row?.letter) void generateLetter(matchId);
      }
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t.common.error),
  });

  if (isPending) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{t.common.error}</AlertDescription>
      </Alert>
    );
  }

  const busy = toggleSelected.isPending;
  const missingLetters = data.selected.filter((m) => !m.letter?.content).length;
  return (
    <div className="space-y-6">
      <Card className="gap-4">
        {/* On phones the package buttons go below the title instead of squeezing it. */}
        <CardHeader className="max-sm:grid-cols-1">
          <CardTitle>{r.title}</CardTitle>
          <CardDescription className="tabular-nums">
            {format(r.summary, {
              count: data.selected.length,
              wanted: data.wanted,
              cost: formatUsd(data.costUsd),
            })}
          </CardDescription>
          <CardAction className="max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-3 max-sm:mt-2 max-sm:justify-self-stretch">
            <PackageActions
              runId={runId}
              status={status}
              missingLetters={missingLetters}
              selectedCount={data.selected.length}
            />
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.totalJobs === 0 ? (
            <Alert>
              <AlertDescription>{r.noJobs}</AlertDescription>
            </Alert>
          ) : data.selected.length === 0 ? (
            <Alert>
              <AlertDescription>{r.empty}</AlertDescription>
            </Alert>
          ) : data.shortfall > 0 ? (
            <Alert>
              <AlertDescription>
                {format(r.shortfall, {
                  count: data.selected.length,
                  wanted: data.wanted,
                  threshold: data.threshold,
                })}
              </AlertDescription>
            </Alert>
          ) : null}
          {data.selected.length > 0 ? (
            <MatchTable
              rows={data.selected}
              numbered
              open={openSelected}
              onToggle={toggleOpen}
              extra={(match) => (
                <LetterPanel
                  runId={runId}
                  match={match}
                  editable={editable}
                  generating={generating.has(match.id)}
                  onGenerate={(id) => void generateLetter(id)}
                  onSaved={() => void refresh()}
                />
              )}
              action={
                editable
                  ? (match) => (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          toggleSelected.mutate({ matchId: match.id, selected: false })
                        }
                      >
                        <Minus aria-hidden />
                        {r.remove}
                      </Button>
                    )
                  : undefined
              }
            />
          ) : null}
        </CardContent>
      </Card>

      {data.additional.length > 0 ? (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="text-base">{r.additional}</CardTitle>
            <CardDescription>{r.additionalHint}</CardDescription>
          </CardHeader>
          <CardContent>
            <MatchTable
              rows={data.additional}
              numbered={false}
              action={
                editable
                  ? (match) => (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => toggleSelected.mutate({ matchId: match.id, selected: true })}
                      >
                        <Plus aria-hidden />
                        {r.add}
                      </Button>
                    )
                  : undefined
              }
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
