import { NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler } from "@/lib/api";
import { setMatchSelected } from "@/lib/runs/selection";

const bodySchema = z.object({ selected: z.boolean() });

/** Add a near miss to the selection, or remove a selected job (REVIEW only). */
export const PATCH = apiHandler<RouteContext<"/api/runs/[id]/matches/[matchId]">>(
  "match_update",
  async (request, ctx) => {
    const { id, matchId } = await ctx.params;
    const body = bodySchema.parse(await request.json());
    await setMatchSelected(id, matchId, body.selected);
    return NextResponse.json({ ok: true });
  },
);
