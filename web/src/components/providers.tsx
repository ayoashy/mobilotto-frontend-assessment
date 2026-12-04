"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { setSignOutReason, stripTokenFromAddressBar, tokenStore } from "@/lib/auth/token-store";
import { notifyHostApp } from "@/lib/embed-bridge";
import { savePendingPlay } from "@/lib/play/pending-play";
import { createQueryClient } from "@/lib/query/client";

const SHOW_DEVTOOLS = process.env.NEXT_PUBLIC_RQ_DEVTOOLS !== "false";

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();

  // A 401 anywhere: forget the session and every cached answer (balances
  // belong to the signed-in player), then go to sign-in.
  const [queryClient] = useState(() => {
    const client: QueryClient = createQueryClient(() => {
      if (!tokenStore.get()) return; // already handled
      setSignOutReason("expired");
      notifyHostApp({ type: "signed_out" });
      tokenStore.clear();
      savePendingPlay(null);
      client.clear();
      router.replace("/sign-in");
    });
    return client;
  });

  // Opened by the Flutter app with #token=…: don't leave the token in the address bar.
  useEffect(stripTokenFromAddressBar, []);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {/* Dev-only panel to inspect every query key and its cached data (removed from production builds). */}
      {SHOW_DEVTOOLS ? <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-right" /> : null}
    </QueryClientProvider>
  );
}
