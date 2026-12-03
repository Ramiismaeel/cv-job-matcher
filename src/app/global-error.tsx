"use client";

import { format, t } from "@/i18n";

/** Last-resort boundary (errors in the root layout). Replaces the whole document. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="de">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "3rem", color: "#111" }}>
        <h1 style={{ fontSize: "1.25rem" }}>{t.errorPage.title}</h1>
        <p>{t.errorPage.hint}</p>
        {error.digest ? (
          <p style={{ fontSize: "0.8rem", color: "#555" }}>
            {format(t.errorPage.reference, { id: error.digest })}
          </p>
        ) : null}
        <button type="button" onClick={reset} style={{ marginTop: "1rem", padding: "0.5rem 1rem" }}>
          {t.common.retry}
        </button>
      </body>
    </html>
  );
}
