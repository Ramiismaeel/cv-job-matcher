/**
 * Data retention (spec §11): delete a candidate with everything that belongs to it, and the
 * daily sweep that does this for every candidate idle for longer than RETENTION_DAYS.
 * Storage and database access are injected, so the rules are unit-tested without either.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Uploads whose CV extraction never finished are removed after a day. */
export const ABANDONED_UPLOAD_MS = DAY_MS;
/** Login attempts hold IP addresses; the rate limiter needs only minutes of them. */
export const LOGIN_ATTEMPT_RETENTION_MS = 7 * DAY_MS;
/** Candidates purged per cron call (keeps one call well inside the function time limit). */
export const CLEANUP_BATCH = 25;

export interface CandidateFootprint {
  id: string;
  runIds: string[];
}

export interface RetentionStore {
  /** Candidate with its run ids, or null. */
  footprint(candidateId: string): Promise<CandidateFootprint | null>;
  /**
   * Candidates without activity since `idleBefore` (neither the candidate nor any of its runs
   * updated since), plus unfinished uploads created before `abandonedBefore`. Oldest first.
   */
  expired(idleBefore: Date, abandonedBefore: Date, limit: number): Promise<CandidateFootprint[]>;
  /** Deletes the candidate row; runs, matches and letters cascade; usage rows stay (no personal data) with their ids cleared. */
  deleteCandidate(candidateId: string): Promise<void>;
  /** Cached job ads fetched before `before` that no run references any more. */
  deleteUnusedJobs(before: Date): Promise<number>;
  deleteLoginAttempts(before: Date): Promise<number>;
}

export interface RetentionStorage {
  /** Deletes every object under the prefix; returns the count. */
  deletePrefix(prefix: string): Promise<number>;
}

/** Storage prefixes holding a candidate's files: the CV and every run's ZIP. */
export function storagePrefixes(footprint: CandidateFootprint): string[] {
  return [`cvs/${footprint.id}/`, ...footprint.runIds.map((runId) => `runs/${runId}/`)];
}

/**
 * Files first, then rows: if deleting files fails, the rows (and so the keys) stay and the
 * next attempt can retry. A failure after the files are gone leaves only rows behind.
 */
export async function purgeCandidate(
  store: RetentionStore,
  storage: RetentionStorage,
  footprint: CandidateFootprint,
): Promise<{ files: number }> {
  let files = 0;
  for (const prefix of storagePrefixes(footprint)) files += await storage.deletePrefix(prefix);
  await store.deleteCandidate(footprint.id);
  return { files };
}

/** "Kandidat löschen". Returns false when the candidate does not exist. */
export async function deleteCandidateData(
  store: RetentionStore,
  storage: RetentionStorage,
  candidateId: string,
): Promise<boolean> {
  const footprint = await store.footprint(candidateId);
  if (!footprint) return false;
  await purgeCandidate(store, storage, footprint);
  return true;
}

export interface CleanupReport {
  candidates: number;
  failed: number;
  files: number;
  jobs: number;
  loginAttempts: number;
  /** More expired candidates are waiting than one batch handles. */
  more: boolean;
}

export async function runCleanup(
  store: RetentionStore,
  storage: RetentionStorage,
  options: {
    now: Date;
    retentionDays: number;
    batch?: number;
    onError?: (id: string, error: unknown) => void;
  },
): Promise<CleanupReport> {
  const now = options.now.getTime();
  const batch = options.batch ?? CLEANUP_BATCH;
  const idleBefore = new Date(now - options.retentionDays * DAY_MS);
  const expired = await store.expired(idleBefore, new Date(now - ABANDONED_UPLOAD_MS), batch + 1);

  const report: CleanupReport = {
    candidates: 0,
    failed: 0,
    files: 0,
    jobs: 0,
    loginAttempts: 0,
    more: expired.length > batch,
  };
  for (const footprint of expired.slice(0, batch)) {
    try {
      report.files += (await purgeCandidate(store, storage, footprint)).files;
      report.candidates++;
    } catch (error) {
      // One failing candidate must not stop the sweep; it is retried tomorrow.
      report.failed++;
      options.onError?.(footprint.id, error);
    }
  }
  report.jobs = await store.deleteUnusedJobs(idleBefore);
  report.loginAttempts = await store.deleteLoginAttempts(
    new Date(now - LOGIN_ATTEMPT_RETENTION_MS),
  );
  return report;
}
