import { t } from "@/i18n";

/** Error carrying the operator-facing message returned by our API. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ErrorBody {
  error?: string;
  issues?: { message?: string }[];
}

/** fetch() for our JSON API: throws ApiError with a German message on failure. */
export async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (response.status === 401) {
    // Session expired: a full reload drops all client state before re-login.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError(401, t.common.error);
  }
  const body = (await response.json().catch(() => ({}))) as T & ErrorBody;
  if (!response.ok) {
    const message =
      body.issues?.[0]?.message ??
      (body.error && !/^[a-z_]+$/.test(body.error) ? body.error : t.common.error);
    throw new ApiError(response.status, message);
  }
  return body;
}
