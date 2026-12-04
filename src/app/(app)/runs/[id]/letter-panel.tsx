"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileText, Loader2, Pencil, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fetchJson } from "@/lib/client/fetch-json";
import { splitParagraphs, wordCount, type LetterContent } from "@/lib/letters/content";
import type { MatchRow } from "@/lib/runs/queries";
import { format, t } from "@/i18n";

const l = t.letters;

function LetterPreview({ letter }: { letter: LetterContent }) {
  return (
    <article className="max-w-3xl space-y-3 rounded-md border bg-background p-4 text-sm leading-relaxed shadow-xs sm:p-6">
      <p className="font-semibold">{letter.subject}</p>
      <p>{letter.salutation}</p>
      {letter.paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <p>{letter.closing}</p>
      <p>{letter.signatureName}</p>
    </article>
  );
}

export function LetterPanel({
  runId,
  match,
  editable,
  generating,
  onGenerate,
  onSaved,
}: {
  runId: string;
  match: MatchRow;
  editable: boolean;
  generating: boolean;
  onGenerate: (matchId: string) => void;
  onSaved: () => void;
}) {
  const letter = match.letter?.content ?? null;
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const save = useMutation({
    mutationFn: () =>
      fetchJson(`/api/runs/${runId}/matches/${match.id}/letter`, {
        method: "PUT",
        body: JSON.stringify({ subject, paragraphs: splitParagraphs(body) }),
      }),
    onSuccess: () => {
      toast.success(l.saved);
      setEditing(false);
      onSaved();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t.common.error),
  });

  function startEditing(current: LetterContent) {
    setSubject(current.subject);
    setBody(current.paragraphs.join("\n\n"));
    setEditing(true);
  }

  const heading = (
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">{l.title}</h4>
      {match.letter?.editedByUser ? <Badge variant="outline">{l.edited}</Badge> : null}
      {letter ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {format(l.words, { count: wordCount(letter.paragraphs) })}
        </span>
      ) : null}
    </div>
  );

  if (generating) {
    return (
      <div className="space-y-2">
        {heading}
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {l.regenerating}
        </p>
      </div>
    );
  }

  if (!letter) {
    return (
      <div className="space-y-2">
        {heading}
        <p className="text-sm text-muted-foreground">{l.missing}</p>
        {editable ? (
          <Button size="sm" onClick={() => onGenerate(match.id)}>
            {l.generate}
          </Button>
        ) : null}
      </div>
    );
  }

  if (editing) {
    const paragraphs = splitParagraphs(body);
    return (
      <form
        className="max-w-3xl space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {heading}
        <div className="space-y-1.5">
          <Label htmlFor={`subject-${match.id}`}>{l.subject}</Label>
          <Input
            id={`subject-${match.id}`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={250}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`body-${match.id}`}>{l.paragraphs}</Label>
          <Textarea
            id={`body-${match.id}`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={16}
            className="leading-relaxed"
          />
          <p className="text-xs text-muted-foreground tabular-nums">
            {format(l.words, { count: wordCount(paragraphs) })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={save.isPending || paragraphs.length === 0}>
            {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {l.save}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
            {l.cancel}
          </Button>
        </div>
      </form>
    );
  }

  const regenerateButton = (
    <Button variant="outline" size="sm">
      <RefreshCw aria-hidden />
      {l.regenerate}
    </Button>
  );

  return (
    <div className="space-y-3">
      {heading}
      <LetterPreview letter={letter} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <a
            href={`/api/runs/${runId}/matches/${match.id}/letter/pdf`}
            target="_blank"
            rel="noopener"
          >
            <FileText aria-hidden />
            {t.package.pdfPreview}
          </a>
        </Button>
        {editable ? (
          <Button variant="outline" size="sm" onClick={() => startEditing(letter)}>
            <Pencil aria-hidden />
            {l.edit}
          </Button>
        ) : null}
        {!editable ? null : match.letter?.editedByUser ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>{regenerateButton}</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{l.regenerate}</AlertDialogTitle>
                <AlertDialogDescription>{l.regenerateConfirm}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{l.cancel}</AlertDialogCancel>
                <AlertDialogAction onClick={() => onGenerate(match.id)}>
                  {l.regenerate}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <Button variant="outline" size="sm" onClick={() => onGenerate(match.id)}>
            <RefreshCw aria-hidden />
            {l.regenerate}
          </Button>
        )}
      </div>
    </div>
  );
}
