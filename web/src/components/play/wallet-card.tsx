"use client";

import { useWallet } from "@/hooks/use-queries";
import { errorMessage } from "@/lib/api/errors";
import { formatNaira } from "@/lib/format";
import { Skeleton, Spinner } from "../ui";

/** The balance, exactly as the server last reported it. */
export function WalletCard() {
  const wallet = useWallet();

  return (
    <section aria-labelledby="wallet-label" className="rounded-2xl bg-wallet p-5 text-wallet-ink shadow-sm">
      <div className="flex items-center justify-between">
        <h2 id="wallet-label" className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[#ff8a85]">
          Wallet balance
        </h2>
        {wallet.isFetching && wallet.data ? (
          <span className="flex items-center gap-1 text-xs text-white/70">
            <Spinner className="size-3" /> Updating
          </span>
        ) : null}
      </div>

      {wallet.data ? (
        // aria-live: screen readers hear the new balance after each play.
        <p className="mt-2 text-4xl font-extrabold tabular-nums" aria-live="polite" data-testid="balance">
          {formatNaira(wallet.data.balance)}
        </p>
      ) : wallet.isError ? (
        <div className="mt-2">
          <p className="text-sm">{errorMessage(wallet.error)}</p>
          <button
            type="button"
            onClick={() => void wallet.refetch()}
            className="mt-2 min-h-10 rounded-lg bg-white/15 px-3 text-sm font-semibold hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
          >
            Try again
          </button>
        </div>
      ) : (
        <Skeleton className="mt-3 h-10 w-40 text-white" />
      )}

      {/* We had a balance, but the latest refresh failed: say so, never pretend it's current. */}
      {wallet.data && wallet.isError ? (
        <p className="mt-1 text-xs text-white/75">Couldn&apos;t refresh just now. Showing the last balance we received.</p>
      ) : null}
    </section>
  );
}
