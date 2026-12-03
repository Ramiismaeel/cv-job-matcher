/**
 * CSV for Excel in a German locale: UTF-8 with BOM (umlauts), semicolon as
 * separator (Excel-DE splits on ";"), CRLF line ends, fields quoted when needed.
 */
const BOM = "﻿";

function field(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  // Neutralize spreadsheet formulas (CSV injection) from third-party job data.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
): string {
  const lines = [header, ...rows].map((row) => row.map(field).join(";"));
  return `${BOM}${lines.join("\r\n")}\r\n`;
}
