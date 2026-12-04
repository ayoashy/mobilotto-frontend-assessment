import { isAxiosError } from "axios";
import type { ApiErrorBody, ApiErrorCode } from "./types";

/**
 * Every failure the UI can see, normalised into one shape:
 *  - "http":    the server answered with an error body, e.g. 402 insufficient_funds
 *  - "offline": the browser knows it has no connection
 *  - "network": online, but no answer (server down, DNS, CORS, connection reset)
 *  - "timeout": we gave up waiting
 */
export type ApiErrorKind = "http" | "offline" | "network" | "timeout";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: ApiErrorCode | "offline" | "network" | "timeout" | "unknown";
  /** Seconds the server asked us to wait (429 Retry-After). */
  readonly retryAfterSeconds: number | null;

  constructor(args: {
    kind: ApiErrorKind;
    status?: number | null;
    code: ApiError["code"];
    retryAfterSeconds?: number | null;
  }) {
    super(args.code);
    this.name = "ApiError";
    this.kind = args.kind;
    this.status = args.status ?? null;
    this.code = args.code;
    this.retryAfterSeconds = args.retryAfterSeconds ?? null;
  }
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Turns whatever axios (or anything else) threw into an ApiError. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isAxiosError<ApiErrorBody>(err)) {
    if (err.response) {
      const retryAfter = Number(err.response.headers["retry-after"]);
      const body = err.response.data;
      const code =
        body && typeof body === "object" && typeof body.error === "string"
          ? (body.error as ApiErrorCode)
          : err.response.status === 503
            ? "unavailable"
            : "unknown";
      return new ApiError({
        kind: "http",
        status: err.response.status,
        code,
        retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      });
    }
    if (isOffline()) return new ApiError({ kind: "offline", code: "offline" });
    if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
      return new ApiError({ kind: "timeout", code: "timeout" });
    }
    return new ApiError({ kind: "network", code: "network" });
  }
  if (isOffline()) return new ApiError({ kind: "offline", code: "offline" });
  return new ApiError({ kind: "network", code: "unknown" });
}

/**
 * Could the request have failed in transit, so that sending the SAME request
 * again (same Idempotency-Key) is the right move? 402/409/400/401 are final
 * answers; retrying them changes nothing.
 */
export function isRetryable(err: ApiError): boolean {
  if (err.kind !== "http") return true; // offline, network, timeout
  return err.status !== null && err.status >= 500;
}

/** One clear sentence for the player. `context` tunes the wording. */
export function errorMessage(err: ApiError, context: "play" | "general" = "general"): string {
  const safeRetry = context === "play" ? " Retrying won't charge you twice." : "";
  switch (err.code) {
    case "insufficient_funds":
      return "Not enough balance for this stake. Choose a smaller stake or top up your wallet.";
    case "unauthorized":
      return "You've been signed out. Please sign in again.";
    case "rate_limited":
      return err.retryAfterSeconds
        ? `Too many requests. Please wait ${err.retryAfterSeconds}s and try again.`
        : "Too many requests. Please wait a moment and try again.";
    case "unavailable":
      return `The service is temporarily down.${safeRetry}`;
    case "offline":
      return `You're offline. Check your connection.${safeRetry}`;
    case "network":
    case "timeout":
      return `We couldn't reach Mobilotto. Check your connection.${safeRetry}`;
    case "duplicate_play":
      return "That play conflicted with an earlier request. We've refreshed your balance. Please play again.";
    case "invalid_phone":
      return "Enter a valid Nigerian mobile number, e.g. 0801 234 5678.";
    case "invalid_code":
      return "That code isn't right. Check the SMS and try again.";
    case "code_expired":
      return "That code has expired. Request a new one.";
    case "invalid_stake":
      return "That stake isn't available. Please pick one of the stakes shown.";
    default:
      return err.status && err.status >= 500
        ? `The service is temporarily down.${safeRetry}`
        : "Something went wrong. Please try again.";
  }
}
