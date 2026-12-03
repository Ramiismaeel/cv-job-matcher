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

export function formatKm(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(value)} km`;
}
