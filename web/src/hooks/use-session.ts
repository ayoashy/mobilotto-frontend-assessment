"use client";

import { useSyncExternalStore } from "react";
import { tokenStore } from "@/lib/auth/token-store";

/** The current session token (null when signed out or during server render). */
export function useToken(): string | null {
  return useSyncExternalStore(tokenStore.subscribe, tokenStore.get, () => null);
}
