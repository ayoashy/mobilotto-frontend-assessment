import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError, isRetryable } from "@/lib/api/errors";

// Every API call goes through the axios interceptor, which turns failures into
// ApiError. Registering it here types `error` as ApiError in every useQuery /
// useMutation, so components can read error.code without casting.
declare module "@tanstack/react-query" {
  interface Register {
    defaultError: ApiError;
  }
}

/**
 * One QueryClient for the app.
 *
 * - A 401 from ANY query or mutation runs onUnauthorized (sign out, clear the
 *   cache, go to sign-in), so no screen has to handle "signed out" itself.
 * - Reads retry twice on network/5xx errors; never on 4xx (a 402 won't change).
 * - Reads refetch when the window regains focus and when the network comes
 *   back, so a player returning to the tab sees a fresh balance.
 */
export function createQueryClient(onUnauthorized: () => void): QueryClient {
  const handle = (error: unknown) => {
    if (error instanceof ApiError && error.code === "unauthorized") onUnauthorized();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: (failureCount, error) =>
          failureCount < 2 && error instanceof ApiError && isRetryable(error),
      },
      mutations: {
        retry: false, // each mutation decides; plays retry with the same key (see usePlay)
      },
    },
  });
}
