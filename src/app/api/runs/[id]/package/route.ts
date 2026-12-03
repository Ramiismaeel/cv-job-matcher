import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { requestPackaging } from "@/lib/package/service";
import { getRunStatus } from "@/lib/runs/queries";
import { t } from "@/i18n";

/** "ZIP erstellen": REVIEW → PACKAGING. The run page's tick loop then builds the ZIP. */
export const POST = apiHandler<RouteContext<"/api/runs/[id]/package">>(
  "run_package",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    await requestPackaging(id);
    const status = await getRunStatus(id);
    if (!status) throw new HttpError(404, t.run.errors.notFound);
    return NextResponse.json(status);
  },
);
