"use client";

import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink, Mail, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatKm, formatUsd } from "@/lib/format";
import type { MatchRow, RunResults as Results } from "@/lib/runs/queries";
import { format, t } from "@/i18n";
import { LetterPanel } from "./letter-panel";

const r = t.run.results;

function ApplyLink({ job }: { job: MatchRow["job"] }) {
  const label = r.applyType[job.applyType];
  if (job.applyType === "EMAIL" && job.applyEmail) {
    return (
      <a href={`mailto:${job.applyEmail}`} className="inline-flex items-center gap-1 underline">
        <Mail className="size-3.5" aria-hidden />
        {label}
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

  return (
    <Table>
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
        {rows.map((match, index) => {
          const expanded = open.has(match.id);
          return (
            <Fragment key={match.id}>
              <TableRow>
                <TableCell className="text-muted-foreground tabular-nums">
                  {numbered ? (match.position ?? index + 1) : ""}
                </TableCell>
                <TableCell className="max-w-72 font-medium whitespace-normal">
                  {match.job.title}
                  {extra && match.selected && !match.letter ? (
                    <span className="mt-1 block text-xs font-normal text-amber-700">
                      {t.letters.missing}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="max-w-56 whitespace-normal">{match.job.company}</TableCell>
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
                  <TableCell colSpan={columns} className="space-y-4 whitespace-normal">
                    <MatchDetails match={match} />
                    {extra?.(match)}
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function RunResults({ runId, editable }: { runId: string; editable: boolean }) {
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
  return (
    <div className="space-y-6">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle>{r.title}</CardTitle>
          <CardDescription className="tabular-nums">
            {format(r.summary, {
              count: data.selected.length,
              wanted: data.wanted,
              cost: formatUsd(data.costUsd),
            })}
          </CardDescription>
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
