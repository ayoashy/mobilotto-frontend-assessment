// Typed shapes of the mock API contract (brief section 05). No `any` anywhere:
// every response the app reads has a type here.

export interface TokenResponse {
  token: string;
}

export interface Wallet {
  balance: number; // whole Naira
  currency: "NGN";
}

export interface LuckyBoxConfig {
  stakes: number[];
  multipliers: number[];
  /** Not in the contract (our mock adds it): the chance of each multiplier. */
  odds?: Array<{ multiplier: number; chance: number }>;
}

export interface Play {
  play_id: string;
  stake: number;
  outcome: "win" | "lose";
  multiplier: number;
  payout: number;
  balance_after: number;
  played_at: string; // ISO 8601
}

/**
 * A play response as the app sees it: the contract's Play, plus whether the
 * server replayed an earlier play for this Idempotency-Key (the
 * `Idempotent-Replayed: true` response header) instead of making a new one.
 */
export interface PlayResult extends Play {
  replayed?: boolean;
}

export interface PlaysPage {
  items: Play[];
  next_cursor: string | null;
}

/** Error codes from the contract, plus the validation codes our mock adds. */
export type ApiErrorCode =
  | "unauthorized" // 401
  | "insufficient_funds" // 402
  | "duplicate_play" // 409
  | "rate_limited" // 429
  | "unavailable" // 503
  | "invalid_phone"
  | "invalid_code"
  | "code_expired"
  | "invalid_stake"
  | "missing_idempotency_key"
  | "invalid_request"
  | "invalid_cursor";

export interface ApiErrorBody {
  error: ApiErrorCode | (string & {});
}
