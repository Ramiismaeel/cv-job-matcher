import { NextResponse } from "next/server";
import { apiHandler, HttpError } from "@/lib/api";
import { getRunStatus } from "@/lib/runs/queries";
import { getRunner } from "@/lib/runs/runner";
import { t } from "@/i18n";

/** One bounded chunk of pipeline work (~40 s budget). Idempotent and locked per run. */
export const maxDuration = 60;

export const POST = apiHandler<RouteContext<"/api/runs/[id]/tick">>(
  "run_tick",
  async (_req, ctx) => {
    const { id } = await ctx.params;
    const outcome = await getRunner().tick(id);
    if (outcome.kind === "not_found") throw new HttpError(404, t.run.errors.notFound);
    const status = await getRunStatus(id);
    if (!status) throw new HttpError(404, t.run.errors.notFound);
    return NextResponse.json(
      {
        ...status,
        locked: outcome.kind === "locked",
        worked: outcome.kind === "ok" && outcome.worked,
      },
      { status: outcome.kind === "locked" ? 409 : 200, headers: { "Cache-Control": "no-store" } },
    );
  },
);
