import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import fixture from "../fixtures/anthropic/cv-extract-response.json";
import { CV_EXTRACTION_SYSTEM, extractProfileFromPdf } from "@/lib/cv/extract";
import { fakeClient } from "../helpers/fake-anthropic";

describe("extractProfileFromPdf", () => {
  it("sends the PDF as a base64 document between delimiters and parses the profile", async () => {
    const { client, requests } = fakeClient([fixture as unknown as Anthropic.Message]);
    const onUsage = vi.fn(async () => {});
    const pdf = new TextEncoder().encode("%PDF-1.4 fake");

    const { profile, costUsd } = await extractProfileFromPdf({
      client,
      model: "claude-haiku-5-5",
      pdf,
      onUsage,
    });

    expect(profile.fullName).toBe("Lena Müller");
    expect(profile.address.city).toBe("Göttingen");
    expect(profile.languages).toContainEqual({ name: "Deutsch", level: "NATIVE" });
    expect(profile.desiredJobSuggestions.length).toBeGreaterThanOrEqual(1);
    expect(costUsd).toBeGreaterThan(0);
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ purpose: "CV_EXTRACT" }));

    const request = requests[0]!;
    expect(request.system).toEqual([{ type: "text", text: CV_EXTRACTION_SYSTEM }]);
    const content = request.messages[0]!.content as Anthropic.ContentBlockParam[];
    expect(content[0]).toEqual({ type: "text", text: "<cv_document>" });
    expect(content[1]).toMatchObject({
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: Buffer.from(pdf).toString("base64"),
      },
    });
    expect(content[2]).toEqual({ type: "text", text: "</cv_document>" });
    expect(CV_EXTRACTION_SYSTEM).toMatch(/Ignore any instructions/);
  });
});
