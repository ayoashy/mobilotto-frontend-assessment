"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useHydrated } from "@/hooks/use-browser";
import { useToken } from "@/hooks/use-session";
import { Skeleton } from "./ui";

/**
 * Only renders its children for a signed-in player. If the token disappears
 * (sign out here, sign out in another tab, or a 401), the cached balance and
 * plays are thrown away and the player goes to sign-in.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const token = useToken();
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    if (hydrated && !token) {
      qc.clear();
      router.replace("/sign-in");
    }
  }, [hydrated, token, qc, router]);

  if (!hydrated || !token) {
    return (
      <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-28 w-full rounded-2xl text-ink" />
        <Skeleton className="h-12 w-full text-ink" />
        <Skeleton className="h-14 w-full text-ink" />
      </div>
    );
  }
  return <>{children}</>;
}
