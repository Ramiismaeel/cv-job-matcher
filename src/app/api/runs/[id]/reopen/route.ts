import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { reopenReview } from "@/lib/package/service";
import { getRunStatus } from "@/lib/runs/queries";
import { t } from "@/i18n";

/** DONE → REVIEW, to edit letters again after a download. */
export const POST = apiHandler<RouteContext<"/api/runs/[id]/reopen">>(
  "run_reopen",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    await reopenReview(id);
    const status = await getRunStatus(id);
    if (!status) throw new HttpError(404, t.run.errors.notFound);
    return NextResponse.json(status);
  },
);
