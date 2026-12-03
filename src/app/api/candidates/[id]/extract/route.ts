import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api";
import { extractCandidateProfile } from "@/lib/cv/extract-service";

export const maxDuration = 60;

export const POST = apiHandler<RouteContext<"/api/candidates/[id]/extract">>(
  "candidates.extract",
  async (_request, ctx) => {
    const { id } = await ctx.params;
    const profile = await extractCandidateProfile(id);
    return NextResponse.json({ profile });
  },
);
