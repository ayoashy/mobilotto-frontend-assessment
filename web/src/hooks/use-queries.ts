"use client";

import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDemoFunds, getLuckyBox, getPlays, getWallet } from "@/lib/api/endpoints";
import type { ApiError } from "@/lib/api/errors";
import type { Wallet } from "@/lib/api/types";
import { mutationKeys, queryKeys } from "@/lib/query/keys";

/**
 * The balance. Shown ONLY from server answers:
 * - fetched on mount, on window focus, on reconnect, and every 30 s
 * - polling pauses while a play is in flight, so a slow poll can't land
 *   after the play and show an older balance
 */
export function useWallet() {
  const playing = useIsMutating({ mutationKey: mutationKeys.play }) > 0;
  return useQuery<Wallet, ApiError>({
    queryKey: queryKeys.wallet,
    queryFn: getWallet,
    refetchInterval: playing ? false : 30_000,
    refetchIntervalInBackground: false,
  });
}

/** Stakes and multipliers. Rarely changes, so it stays fresh for 5 minutes. */
export function useLuckyBox() {
  return useQuery({
    queryKey: queryKeys.game("lucky-box"),
    queryFn: getLuckyBox,
    staleTime: 5 * 60_000,
  });
}

/** The player's plays, newest first, one page (10) at a time. */
export function usePlays() {
  return useInfiniteQuery({
    queryKey: queryKeys.plays,
    queryFn: ({ pageParam }) => getPlays(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
}

/** Mock-only: add demo funds. The new balance comes from the server's answer. */
export function useAddDemoFunds() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: addDemoFunds,
    onSuccess: async (wallet) => {
      await qc.cancelQueries({ queryKey: queryKeys.wallet });
      qc.setQueryData(queryKeys.wallet, wallet);
    },
  });
}
