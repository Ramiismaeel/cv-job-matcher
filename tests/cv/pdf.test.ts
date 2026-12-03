import { describe, expect, it } from "vitest";
import { hasPdfMagic } from "@/lib/cv/pdf";

const enc = (s: string) => new TextEncoder().encode(s);

describe("hasPdfMagic", () => {
  it("accepts a PDF header at the start or within the first KB", () => {
    expect(hasPdfMagic(enc("%PDF-1.7\n..."))).toBe(true);
    expect(hasPdfMagic(new Uint8Array([...new Uint8Array(100), ...enc("%PDF-1.4")]))).toBe(true);
  });

  it("rejects other content", () => {
    expect(hasPdfMagic(enc("<html>%PDF</html>"))).toBe(false);
    expect(hasPdfMagic(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(false); // ZIP/DOCX
    expect(hasPdfMagic(new Uint8Array())).toBe(false);
    expect(hasPdfMagic(new Uint8Array([...new Uint8Array(2000), ...enc("%PDF-1.4")]))).toBe(false);
  });
});
