"use client";

import { useEffect, useRef } from "react";
import { usePlays } from "@/hooks/use-queries";
import { errorMessage } from "@/lib/api/errors";
import type { Play } from "@/lib/api/types";
import { formatNaira, formatPlayTime } from "@/lib/format";
import { Notice, SecondaryButton, Skeleton, Spinner } from "../ui";

function PlayRow({ play }: { play: Play }) {
  const win = play.outcome === "win";
  return (
    <li className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="font-bold text-ink">
          {win ? `Win · ${play.multiplier}×` : "No win"}
          <span className="ml-2 text-xs font-normal text-ink-muted">Stake {formatNaira(play.stake)}</span>
        </p>
        <p className="text-xs text-ink-muted">
          <time dateTime={play.played_at}>{formatPlayTime(play.played_at)}</time> · balance after{" "}
          {formatNaira(play.balance_after)}
        </p>
      </div>
      <p className={`shrink-0 font-extrabold tabular-nums ${win ? "text-win" : "text-ink-muted"}`}>
        {win ? `+${formatNaira(play.payout)}` : formatNaira(0)}
      </p>
    </li>
  );
}

/**
 * Newest first, 10 at a time. More load when the bottom of the list scrolls
 * into view, or when the player taps "Load more" (keyboard and screen-reader
 * friendly, and a fallback if IntersectionObserver isn't available).
 */
export function HistoryList() {
  const plays = usePlays();
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = plays;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (plays.isPending) {
    return (
      <ul aria-busy="true" aria-label="Loading plays" className="space-y-3">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i}>
            <Skeleton className="h-12 w-full text-ink" />
          </li>
        ))}
      </ul>
    );
  }
  if (plays.isError && !plays.data) {
    return (
      <Notice action={<SecondaryButton onClick={() => void plays.refetch()}>Try again</SecondaryButton>}>
        Couldn&apos;t load your plays. {errorMessage(plays.error)}
      </Notice>
    );
  }

  const items = plays.data.pages.flatMap((p) => p.items);
  if (items.length === 0) {
    return <Notice tone="info">No plays yet. Your plays will show up here, newest first.</Notice>;
  }

  return (
    <div>
      <ul className="rounded-2xl border border-line bg-card px-4" aria-label="Your plays">
        {items.map((p) => (
          <PlayRow key={p.play_id} play={p} />
        ))}
      </ul>

      <div ref={sentinel} className="mt-4 flex flex-col items-center gap-2">
        {isFetchNextPageError ? (
          <Notice action={<SecondaryButton onClick={() => void fetchNextPage()}>Try again</SecondaryButton>}>
            Couldn&apos;t load more plays. {plays.error ? errorMessage(plays.error) : ""}
          </Notice>
        ) : hasNextPage ? (
          <SecondaryButton onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? (
              <span className="flex items-center gap-2">
                <Spinner /> Loading…
              </span>
            ) : (
              "Load more"
            )}
          </SecondaryButton>
        ) : (
          <p className="text-xs text-ink-muted">That&apos;s all your plays.</p>
        )}
      </div>
    </div>
  );
}
