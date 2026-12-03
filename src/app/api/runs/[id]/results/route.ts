import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { getRunResults } from "@/lib/runs/queries";
import { t } from "@/i18n";

export const GET = apiHandler<RouteContext<"/api/runs/[id]/results">>(
  "run_results",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    const results = await getRunResults(id);
    if (!results) throw new HttpError(404, t.run.errors.notFound);
    return NextResponse.json(results, { headers: { "Cache-Control": "no-store" } });
  },
);
