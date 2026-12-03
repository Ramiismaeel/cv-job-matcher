import path from "node:path";
import { Font } from "@react-pdf/renderer";

export const PDF_FONT = "Noto Sans";
let registered = false;

/**
 * Embedded font with full German coverage (umlauts, ß, „“, –, €), bundled in
 * assets/fonts (SIL OFL). The files are traced into the serverless bundle via
 * outputFileTracingIncludes in next.config.ts.
 */
export function registerPdfFonts(): void {
  if (registered) return;
  const dir = path.join(process.cwd(), "assets", "fonts");
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: path.join(dir, "NotoSans-Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "NotoSans-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // react-pdf hyphenates with English rules by default; German letters must not be split wrongly.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
