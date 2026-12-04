"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { playLuckyBox } from "@/lib/api/endpoints";
import { ApiError, isRetryable } from "@/lib/api/errors";
import type { PlayResult, Wallet } from "@/lib/api/types";
import { notifyHostApp } from "@/lib/embed-bridge";
import { loadPendingPlay, newIdempotencyKey, savePendingPlay, type PendingPlay } from "@/lib/play/pending-play";
import { mutationKeys, queryKeys } from "@/lib/query/keys";

interface PlayVars {
  stake: number;
  idempotencyKey: string;
}

/**
 * "One tap is one play."
 *
 * 1. A deliberate tap creates a NEW Idempotency-Key and records it as the
 *    pending play BEFORE sending (so even a page reload mid-play remembers it).
 * 2. While the request is in flight, further taps do nothing (a ref guard,
 *    not only the disabled button, so two taps in the same frame can't race).
 * 3. Network errors, timeouts and 503s are retried automatically with the SAME
 *    key (React Query re-runs the mutation with the same variables). If those
 *    retries fail too, the pending play stays, and the next tap RETRIES it
 *    with the same key instead of making a new play.
 * 4. Final answers (402, 409, 400, 401) clear the pending play.
 * 5. The balance is set from the server's balance_after, then the wallet and
 *    history are refetched (query-key invalidation) so every screen agrees.
 * 6. "In flight" is GLOBAL, not per component: if the player leaves the Play
 *    screen mid-play and comes back, this is a new hook instance, but the
 *    original request is still running in the shared mutation cache. We read
 *    that (useIsMutating) so the screen shows "Playing…" rather than offering
 *    a "Retry" for a play that has not finished yet.
 */
export function usePlay({ autoRetries = 2 }: { autoRetries?: number } = {}) {
  const qc = useQueryClient();
  const [pending, setPendingState] = useState<PendingPlay | null>(null);
  const inFlight = useRef(false);
  // Any play mutation in flight, including one started by an earlier
  // (unmounted) instance of this hook.
  const playingAnywhere = useIsMutating({ mutationKey: mutationKeys.play }) > 0;

  // sessionStorage is only readable in the browser, so load after mount, and
  // re-read whenever a play settles: a play started before this screen was
  // (re)mounted updates storage in its own callbacks, not our state.
  useEffect(() => {
    if (playingAnywhere) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync from browser storage
    setPendingState(loadPendingPlay());
  }, [playingAnywhere]);

  const setPending = useCallback((p: PendingPlay | null) => {
    savePendingPlay(p);
    setPendingState(p);
  }, []);

  const refreshMoney = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.wallet });
    void qc.invalidateQueries({ queryKey: queryKeys.plays });
  }, [qc]);

  const mutation = useMutation<PlayResult, ApiError, PlayVars>({
    mutationKey: mutationKeys.play,
    mutationFn: (vars) => playLuckyBox(vars),
    // Fail fast when offline instead of silently queueing a bet to fire later.
    networkMode: "always",
    retry: (failureCount, error) => failureCount < autoRetries && isRetryable(error) && error.kind !== "offline",
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    onSuccess: async (play) => {
      setPending(null);
      // Stop any wallet fetch that started before the play, so it can't
      // overwrite the newer balance when it lands.
      await qc.cancelQueries({ queryKey: queryKeys.wallet });
      qc.setQueryData<Wallet>(queryKeys.wallet, (old) => ({
        currency: old?.currency ?? "NGN",
        balance: play.balance_after, // the server's number, never our own maths
      }));
      refreshMoney(); // then confirm with GET /wallet and refresh History
      notifyHostApp({ type: "play", play }); // no-op unless embedded in the Flutter app
    },
    onError: (error) => {
      if (!isRetryable(error)) setPending(null);
      // The play may or may not have happened (e.g. a 503 after the server
      // recorded it), so re-read the balance and history from the server.
      refreshMoney();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const play = useCallback(
    (stake: number) => {
      // Double-tap guard: this instance's ref (same frame), and any play still
      // running from before this screen was remounted.
      if (inFlight.current || qc.isMutating({ mutationKey: mutationKeys.play }) > 0) return;
      // Retry of an unconfirmed play → same key. Otherwise → a new play, new key.
      const reuse = pending && pending.stake === stake;
      const attempt: PendingPlay = reuse ? pending : { idempotencyKey: newIdempotencyKey(), stake, createdAt: Date.now() };
      inFlight.current = true; // only once the request is really about to be sent
      setPending(attempt);
      mutation.mutate({ stake, idempotencyKey: attempt.idempotencyKey });
    },
    [mutation, pending, setPending, qc],
  );

  /** The player gives up on an unconfirmed play; re-read what really happened. */
  const discardPending = useCallback(() => {
    setPending(null);
    mutation.reset();
    refreshMoney();
  }, [mutation, refreshMoney, setPending]);

  const isPlaying = mutation.isPending || playingAnywhere;
  return {
    play,
    discardPending,
    isPlaying,
    /** Automatic retries so far for the current tap (0 on the first attempt). */
    retryCount: mutation.failureCount,
    result: mutation.data ?? null,
    error: mutation.error ?? null,
    /** A play we sent but never got a clear answer for (only when not in flight). */
    unconfirmed: isPlaying ? null : pending,
  };
}
