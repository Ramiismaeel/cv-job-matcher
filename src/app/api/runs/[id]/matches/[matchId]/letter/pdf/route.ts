import { env } from "@/env";
import { apiHandler, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { readLetter } from "@/lib/letters/content";
import { renderLetterPdf } from "@/lib/package/letter-pdf";
import { letterFileName, placeAndDate } from "@/lib/package/names";
import { t } from "@/i18n";

/** "PDF ansehen": the letter rendered exactly as in the ZIP, shown inline. Nothing is stored. */
export const GET = apiHandler<RouteContext<"/api/runs/[id]/matches/[matchId]/letter/pdf">>(
  "letter_pdf",
  async (_req, ctx) => {
    const { id, matchId } = await ctx.params;
    const match = await db.match.findFirst({
      where: { id: matchId, runId: id },
      include: {
        job: true,
        letter: true,
        run: {
          select: {
            candidate: {
              select: {
                fullName: true,
                street: true,
                postalCode: true,
                city: true,
                phone: true,
                email: true,
              },
            },
          },
        },
      },
    });
    const letter = match?.letter ? readLetter(match.letter.content) : null;
    if (!match || !letter) throw new HttpError(404, t.letters.errors.notFound);
    const candidate = match.run.candidate;
    const pdf = await renderLetterPdf({
      candidate,
      recipient: {
        company: match.job.company,
        contactPerson: match.job.contactPerson,
        street: match.job.street,
        postalCode: match.job.postalCode,
        city: match.job.city,
      },
      placeAndDate: placeAndDate(candidate.city, new Date(), env.APP_TIMEZONE),
      letter,
    });
    const fileName = letterFileName(match.position ?? 0, match.job.company, match.job.title)
      .split("/")
      .pop();
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
