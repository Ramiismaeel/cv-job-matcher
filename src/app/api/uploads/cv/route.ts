import { NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler } from "@/lib/api";
import { createCandidateForUpload } from "@/lib/candidates/service";
import { CV_CONTENT_TYPE, CV_MAX_BYTES } from "@/lib/cv/pdf";
import { presignPut } from "@/lib/r2";

const bodySchema = z.object({
  contentType: z.literal(CV_CONTENT_TYPE, { error: "Nur PDF-Dateien sind erlaubt." }),
  size: z.number().int().positive().max(CV_MAX_BYTES, { error: "Die Datei ist größer als 10 MB." }),
});

/** Returns a presigned PUT URL so the browser uploads the CV straight to R2. */
export const POST = apiHandler("uploads.cv", async (request) => {
  const body = bodySchema.parse(await request.json());
  const { id, cvFileKey } = await createCandidateForUpload();
  const uploadUrl = await presignPut({
    key: cvFileKey,
    contentType: body.contentType,
    contentLength: body.size,
  });
  return NextResponse.json({ candidateId: id, uploadUrl });
});
