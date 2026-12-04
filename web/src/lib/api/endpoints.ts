// One typed function per endpoint in the contract. Components never call
// axios directly; they go through React Query hooks that call these.

import { http } from "./client";
import type { LuckyBoxConfig, PlayResult, PlaysPage, TokenResponse, Wallet } from "./types";

export async function requestOtp(phone: string): Promise<void> {
  await http.post("/auth/otp/request", { phone });
}

export async function verifyOtp(phone: string, code: string): Promise<TokenResponse> {
  const { data } = await http.post<TokenResponse>("/auth/otp/verify", { phone, code });
  return data;
}

export async function getWallet(): Promise<Wallet> {
  const { data } = await http.get<Wallet>("/wallet");
  return data;
}

export async function getLuckyBox(): Promise<LuckyBoxConfig> {
  const { data } = await http.get<LuckyBoxConfig>("/games/lucky-box");
  return data;
}

/**
 * One play. The caller supplies the Idempotency-Key: a NEW key for each
 * deliberate play, the SAME key when retrying after a network error.
 */
export async function playLuckyBox(args: { stake: number; idempotencyKey: string }): Promise<PlayResult> {
  const res = await http.post<PlayResult>(
    "/games/lucky-box/plays",
    { stake: args.stake },
    { headers: { "Idempotency-Key": args.idempotencyKey } },
  );
  // A retry whose first attempt had already gone through: tell the player it
  // is the SAME play (not a second charge). The mock exposes this header via CORS.
  return res.headers["idempotent-replayed"] === "true" ? { ...res.data, replayed: true } : res.data;
}

export async function getPlays(cursor: string | null): Promise<PlaysPage> {
  const { data } = await http.get<PlaysPage>("/plays", {
    params: cursor ? { cursor, limit: 10 } : { limit: 10 },
  });
  return data;
}

/** Mock-only helper (not in the contract): add demo funds to the wallet. */
export async function addDemoFunds(amount: number): Promise<Wallet> {
  const { data } = await http.post<Wallet>("/dev/deposit", { amount });
  return data;
}
