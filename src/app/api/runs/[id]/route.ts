import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { getRunStatus } from "@/lib/runs/queries";
import { t } from "@/i18n";

/** Status snapshot, polled by the run page every ~2 s. */
export const GET = apiHandler<RouteContext<"/api/runs/[id]">>("run_status", async (_req, ctx) => {
  const { id } = await ctx.params;
  const status = await getRunStatus(id);
  if (!status) throw new HttpError(404, t.run.errors.notFound);
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
});
