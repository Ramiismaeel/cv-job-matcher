/**
 * Minimal promise concurrency limiter (like p-limit). One limiter per external
 * API keeps at most `max` requests in flight per server instance.
 */
export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

export function createLimiter(max: number): Limiter {
  if (!Number.isInteger(max) || max < 1) throw new Error("createLimiter: max must be >= 1");
  let active = 0;
  const queue: (() => void)[] = [];

  const next = () => {
    if (active >= max) return;
    const start = queue.shift();
    if (start) {
      active++;
      start();
    }
  };

  return <T>(task: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      queue.push(() => {
        task()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
}

/** Shared limiters (spec: 2–3 concurrent requests to Claude and to the BA API). */
export const claudeLimiter = createLimiter(3);
export const jobSourceLimiter = createLimiter(3);
