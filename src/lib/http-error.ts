/**
 * Error with an HTTP status and a message that is safe to show to the operator.
 * Kept free of Next.js imports so services (and CLI scripts) can throw it.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
