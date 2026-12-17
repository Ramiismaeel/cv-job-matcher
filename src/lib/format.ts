/** German display formatting helpers (timezone from APP_TIMEZONE where relevant). */

export function formatDateTime(date: Date, timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

export function formatDate(date: Date, timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone }).format(date);
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

/** Token counts, compact: "850", "12.400", "1,3 Mio.". */
export function formatTokens(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    notation: value >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

/** Month name of `date` in `timeZone`, e.g. "Dezember". */
export function formatMonth(date: Date, timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat("de-DE", { month: "long", timeZone }).format(date);
}

export function formatKm(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(value)} km`;
}

/** Search area of a run: "Ganz Deutschland" or "Berlin, Umkreis 50 km". */
export function formatSearchArea(params: { searchCity?: string; radiusKm?: number }): string {
  const city = params.searchCity?.trim() ?? "";
  if (!city || !params.radiusKm) return "Ganz Deutschland";
  return `${city}, Umkreis ${formatKm(params.radiusKm)}`;
}
