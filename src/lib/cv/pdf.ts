export const CV_MAX_BYTES = 10 * 1024 * 1024;
export const CV_CONTENT_TYPE = "application/pdf";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/**
 * True if the bytes contain the PDF header. Like most readers we accept the
 * header within the first 1024 bytes (some generators prepend junk).
 */
export function hasPdfMagic(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length - PDF_MAGIC.length, 1024);
  for (let offset = 0; offset <= limit; offset++) {
    if (PDF_MAGIC.every((byte, i) => bytes[offset + i] === byte)) return true;
  }
  return false;
}
