import "server-only";
import { PIPELINE } from "@config/pipeline";
import { db } from "@/lib/db";
import {
  createPrefilter,
  isTraineePosition,
  rankForShortlist,
  shortlistSize,
} from "@/lib/matching/prefilter";
import { format, t } from "@/i18n";
import type { StepHandler } from "../engine";
import { loadRunInput } from "./context";

/** PREFILTERING: deterministic keyword score, keep the top min(4 × wanted, 60). */
export function prefilteringStep(): StepHandler {
  return async (ctx) => {
    const input = await loadRunInput(ctx.runId);
    const { profile, params } = input;
    const matches = await db.match.findMany({
      where: { runId: ctx.runId },
      select: {
        id: true,
        distanceKm: true,
        job: { select: { title: true, description: true, publishedAt: true } },
      },
    });

    const score = createPrefilter({
      titles: [
        params.desiredJob,
        ...profile.desiredJobSuggestions,
        ...(profile.currentTitle ? [profile.currentTitle] : []),
        ...profile.experience.slice(0, 5).map((e) => e.title),
      ],
      skills: profile.skills,
    });
    // Apprenticeships, student jobs, internships and Minijobs are skipped unless
    // the operator searches for exactly that (e.g. "Ausbildung Elektroniker").
    const allowTrainee = isTraineePosition(params.desiredJob);
    const scored = matches.map((m) => ({
      id: m.id,
      prefilterScore: score(m.job),
      excluded: !allowTrainee && isTraineePosition(m.job.title),
      distanceKm: m.distanceKm,
      publishedAt: m.job.publishedAt,
    }));
    const size = shortlistSize(
      params.applicationsWanted,
      PIPELINE.shortlistFactor,
      PIPELINE.shortlistCap,
    );
    const shortlisted = new Set(
      rankForShortlist(
        scored.filter((m) => !m.excluded),
        size,
      ).map((m) => m.id),
    );

    await db.$transaction(
      scored.map((m) =>
        db.match.update({
          where: { id: m.id },
          data: { prefilterScore: m.prefilterScore, shortlisted: shortlisted.has(m.id) },
        }),
      ),
    );
    ctx.state.shortlistSize = shortlisted.size;
    return {
      next: "ENRICHING",
      detail: format(t.run.detail.prefiltered, { kept: shortlisted.size, total: matches.length }),
    };
  };
}
