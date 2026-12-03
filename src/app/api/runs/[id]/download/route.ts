import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { objectExists, presignGet } from "@/lib/r2";
import { t } from "@/i18n";

/** "Herunterladen": redirect to a presigned R2 URL valid for one hour (spec §10). */
export const GET = apiHandler<RouteContext<"/api/runs/[id]/download">>(
  "run_download",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    const run = await db.searchRun.findUnique({
      where: { id },
      select: { status: true, zipFileKey: true },
    });
    if (!run) throw new HttpError(404, t.run.errors.notFound);
    if (run.status !== "DONE") throw new HttpError(409, t.package.errors.notDone);
    // The ZIP can be gone (R2 lifecycle rule); say so instead of R2's XML error page.
    if (!run.zipFileKey || !(await objectExists(run.zipFileKey))) {
      throw new HttpError(410, t.package.errors.noFile);
    }
    const url = await presignGet({
      key: run.zipFileKey,
      downloadName: run.zipFileKey.split("/").pop(),
      expiresInSeconds: 3600,
    });
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  },
);
