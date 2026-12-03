import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireApiSession, UnauthorizedError } from "@/lib/auth/session";
import type { SessionPayload } from "@/lib/auth/jwt";
import { logger } from "@/lib/logger";

/** Error with an HTTP status and a message that is safe to show to the operator. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function errorResponse(error: unknown, context: string): NextResponse {
  if (error instanceof UnauthorizedError) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "invalid_request",
        issues: error.issues.map((i) => ({ path: i.path, message: i.message })),
      },
      { status: 400 },
    );
  }
  logger.error("api_error", { context, error });
  return NextResponse.json({ error: "internal_error" }, { status: 500 });
}

type Handler<Ctx> = (request: Request, ctx: Ctx, session: SessionPayload) => Promise<Response>;

/**
 * Wraps a Route Handler: verifies the session on the server (never relying on
 * the Proxy alone) and maps errors to JSON responses.
 */
export function apiHandler<Ctx>(context: string, handler: Handler<Ctx>) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    try {
      const session = await requireApiSession();
      return await handler(request, ctx, session);
    } catch (error) {
      return errorResponse(error, context);
    }
  };
}
