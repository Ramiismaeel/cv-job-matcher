/**
 * Minimal structured logger. Rule (DSGVO): log IDs, statuses and counts only;
 * never names, emails, CV text, letters or job descriptions. Errors are reduced
 * to name/message/stack; `meta` values must be primitives.
 */
type Primitive = string | number | boolean | null | undefined;
type Meta = Record<string, Primitive | unknown>;

function serializeError(error: unknown): Record<string, Primitive> {
  if (error instanceof Error) {
    const status = (error as { status?: unknown }).status;
    return {
      errorName: error.name,
      errorMessage: error.message.slice(0, 500),
      errorStatus: typeof status === "number" ? status : undefined,
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack,
    };
  }
  return { errorMessage: String(error).slice(0, 500) };
}

function write(level: "info" | "warn" | "error", event: string, meta: Meta = {}): void {
  if (process.env.NODE_ENV === "test") return;
  const { error, ...rest } = meta;
  const safe: Record<string, Primitive> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (value === null || ["string", "number", "boolean", "undefined"].includes(typeof value)) {
      safe[key] = value as Primitive;
    }
  }
  const line = JSON.stringify({
    level,
    event,
    time: new Date().toISOString(),
    ...safe,
    ...(error === undefined ? {} : serializeError(error)),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export const logger = {
  info: (event: string, meta?: Meta) => write("info", event, meta),
  warn: (event: string, meta?: Meta) => write("warn", event, meta),
  error: (event: string, meta?: Meta) => write("error", event, meta),
};
