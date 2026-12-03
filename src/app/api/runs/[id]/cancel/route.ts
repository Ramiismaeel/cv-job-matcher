import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { ACTIVE_STATUSES } from "@/lib/runs/progress";
import { getRunStatus } from "@/lib/runs/queries";
import { t } from "@/i18n";

/** Cancel an active run. A tick in flight notices (status-guarded writes) and stops. */
export const POST = apiHandler<RouteContext<"/api/runs/[id]/cancel">>(
  "run_cancel",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    await db.searchRun.updateMany({
      where: { id, status: { in: [...ACTIVE_STATUSES] } },
      data: { status: "CANCELLED", finishedAt: new Date(), stepDetail: "" },
    });
    const status = await getRunStatus(id);
    if (!status) throw new HttpError(404, t.run.errors.notFound);
    return NextResponse.json(status);
  },
);
