"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { format, t } from "@/i18n";

/** Error boundary for every signed-in page; the header stays usable. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Only the digest: the server log has the details under the same id.
    console.error("page_error", error.digest ?? error.name);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <Alert variant="destructive">
        <AlertTitle>{t.errorPage.title}</AlertTitle>
        <AlertDescription>
          <p>{t.errorPage.hint}</p>
          {error.digest ? (
            <p className="mt-1 text-xs">{format(t.errorPage.reference, { id: error.digest })}</p>
          ) : null}
        </AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Button onClick={reset}>{t.common.retry}</Button>
        <Button variant="outline" asChild>
          <Link href="/">{t.common.home}</Link>
        </Button>
      </div>
    </div>
  );
}
