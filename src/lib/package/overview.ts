import { cityForAddress } from "./names";
import type { PackageRow } from "./types";

export const APPLY_LABEL: Record<PackageRow["applyType"], string> = {
  EXTERNAL_URL: "Link",
  EMAIL: "E-Mail",
  PORTAL: "Portal",
};

export const OVERVIEW_HEADER = [
  "Nr.",
  "Stelle",
  "Firma",
  "Ort",
  "Entfernung (km)",
  "Match %",
  "Bewerbungsweg",
  "Link / E-Mail",
  "Referenznummer",
] as const;

/** The apply target the operator clicks: the email address or the URL. */
export function applyTarget(
  row: Pick<PackageRow, "applyType" | "applyUrl" | "applyEmail">,
): string {
  if (row.applyType === "EMAIL" && row.applyEmail) return row.applyEmail;
  return row.applyUrl ?? row.applyEmail ?? "";
}

/** Short display form of a URL for the PDF table: host + path, without query, capped. */
export function displayUrl(url: string, max = 42): string {
  try {
    const u = new URL(url);
    const text = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  } catch {
    return url.length > max ? `${url.slice(0, max - 1)}…` : url;
  }
}

/**
 * Breaks a long token (URL, e-mail) into lines of at most `max` characters, preferring to
 * break after a separator. react-pdf only wraps at spaces and hyphens, so long links would
 * otherwise run into the next column.
 */
export function wrapToken(text: string, max: number): string {
  const lines: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = -1;
    for (let i = window.length - 1; i > max / 3; i--) {
      if ("/-_.?&=@".includes(window[i]!)) {
        cut = i + 1;
        break;
      }
    }
    if (cut === -1) cut = max;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  lines.push(rest);
  return lines.join("\n");
}

export function overviewCells(row: PackageRow): (string | number)[] {
  return [
    row.position,
    row.title,
    row.company,
    cityForAddress(row.city),
    row.distanceKm === null ? "" : Math.round(row.distanceKm),
    row.score ?? "",
    APPLY_LABEL[row.applyType],
    applyTarget(row),
    row.referenceNumber ?? "",
  ];
}
