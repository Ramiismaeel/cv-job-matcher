import type { RunStatus } from "@/generated/prisma/enums";

/** Overall progress (0–100) at the start and end of each step. */
const RANGES: Record<RunStatus, readonly [number, number]> = {
  QUEUED: [0, 0],
  EXPANDING: [0, 5],
  FETCHING: [5, 25],
  PREFILTERING: [25, 28],
  ENRICHING: [28, 45],
  SCORING: [45, 85],
  SELECTING: [85, 87],
  WRITING: [87, 100],
  REVIEW: [100, 100],
  PACKAGING: [100, 100],
  DONE: [100, 100],
  FAILED: [0, 0],
  CANCELLED: [0, 0],
};

export function progressFor(status: RunStatus, fraction = 0): number {
  const [from, to] = RANGES[status];
  const f = Math.min(1, Math.max(0, fraction));
  return Math.round(from + (to - from) * f);
}

/** Statuses in which ticks do pipeline work. REVIEW waits for the operator. */
export const ACTIVE_STATUSES: readonly RunStatus[] = [
  "QUEUED",
  "EXPANDING",
  "FETCHING",
  "PREFILTERING",
  "ENRICHING",
  "SCORING",
  "SELECTING",
  "WRITING",
  "PACKAGING",
];

export function isActive(status: RunStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}
