"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { fetchJson } from "@/lib/client/fetch-json";
import { CV_CONTENT_TYPE, CV_MAX_BYTES } from "@/lib/cv/pdf";
import { cn } from "@/lib/utils";
import { format, t } from "@/i18n";

type Phase = { kind: "idle" } | { kind: "uploading"; percent: number } | { kind: "extracting" };

function validate(file: File): string | null {
  if (file.type !== CV_CONTENT_TYPE && !file.name.toLowerCase().endsWith(".pdf")) {
    return t.upload.errors.type;
  }
  if (file.size === 0) return t.upload.errors.empty;
  if (file.size > CV_MAX_BYTES) return t.upload.errors.size;
  return null;
}

/** PUT with upload progress (fetch has no upload progress events). */
function putWithProgress(url: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", CV_CONTENT_TYPE);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(t.upload.errors.upload));
    xhr.onerror = () => reject(new Error(t.upload.errors.upload));
    xhr.send(file);
  });
}

export function CvUpload() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);

  const mutation = useMutation({
    mutationFn: async (file: File) => {
      setPhase({ kind: "uploading", percent: 0 });
      const { candidateId, uploadUrl } = await fetchJson<{
        candidateId: string;
        uploadUrl: string;
      }>("/api/uploads/cv", {
        method: "POST",
        body: JSON.stringify({ contentType: CV_CONTENT_TYPE, size: file.size }),
      });
      await putWithProgress(uploadUrl, file, (percent) => setPhase({ kind: "uploading", percent }));
      setPhase({ kind: "extracting" });
      await fetchJson(`/api/candidates/${candidateId}/extract`, { method: "POST" });
      return candidateId;
    },
    onSuccess: (candidateId) => router.push(`/candidates/${candidateId}`),
    onError: (error) => {
      setPhase({ kind: "idle" });
      toast.error(error instanceof Error ? error.message : t.upload.errors.extract);
    },
  });

  const [clientError, setClientError] = useState<string | null>(null);
  const busy = phase.kind !== "idle";

  function handleFile(file: File | undefined) {
    if (!file || busy) return;
    const error = validate(file);
    setClientError(error);
    if (!error) mutation.mutate(file);
  }

  return (
    <div className="space-y-4">
      <label
        htmlFor="cv-file"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex min-h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:bg-muted/50",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <FileUp className="size-10 text-muted-foreground" aria-hidden />
        <span className="text-sm text-muted-foreground">{t.upload.dropzone}</span>
        {/* The whole label opens the file dialog; this only looks like a button. */}
        <span className={buttonVariants({ variant: "secondary", size: "sm" })}>
          {t.upload.choose}
        </span>
        <input
          id="cv-file"
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>

      <div aria-live="polite" className="space-y-2">
        {phase.kind === "uploading" ? (
          <>
            <Progress value={phase.percent} />
            <p className="text-sm text-muted-foreground">
              {format(t.upload.uploading, { percent: phase.percent })}
            </p>
          </>
        ) : null}
        {phase.kind === "extracting" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t.upload.extracting}
          </p>
        ) : null}
        {clientError ? (
          <Alert variant="destructive">
            <AlertDescription>{clientError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
