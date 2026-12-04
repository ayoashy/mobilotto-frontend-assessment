"use client";

import { useEffect, useState } from "react";
import { useOnline } from "@/hooks/use-browser";
import { usePlay } from "@/hooks/use-play";
import { useAddDemoFunds, useLuckyBox, usePlays, useWallet } from "@/hooks/use-queries";
import { errorMessage } from "@/lib/api/errors";
import { DEMO_TOOLS } from "@/lib/demo";
import { formatNaira } from "@/lib/format";
import { Notice, SecondaryButton, Skeleton, Spinner, focusRing } from "../ui";
import { ResultCard } from "./result-card";
import { StakePicker } from "./stake-picker";


/** 0.14 → "1 in 7"; 0.005 → "1 in 200". */
function formatOdds(chance: number): string {
  return chance > 0 ? `1 in ${Math.round(1 / chance).toLocaleString("en-NG")}` : "never";
}

/** Stakes, the Play button, errors and the last result. */
export function PlayPanel({ autoRetries }: { autoRetries?: number }) {
  const online = useOnline();
  const game = useLuckyBox();
  const wallet = useWallet();
  const plays = usePlays();
  const demoFunds = useAddDemoFunds();
  const { play, discardPending, isPlaying, retryCount, result, error, unconfirmed } = usePlay({ autoRetries });

  const [stake, setStake] = useState<number | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(0); // set from event handlers/effects, never during render

  // Default stake = the middle one, as in the design (₦200).
  const stakes = game.data?.stakes ?? [];
  const selected = unconfirmed?.stake ?? stake ?? stakes[Math.floor(stakes.length / 2)] ?? null;

  // 429: block Play until Retry-After has passed, with a visible countdown.
  useEffect(() => {
    if (error?.code === "rate_limited") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- start the countdown when the error arrives
      setCooldownUntil(Date.now() + (error.retryAfterSeconds ?? 5) * 1000);
      setNow(Date.now());
    }
  }, [error]);
  useEffect(() => {
    if (cooldownUntil <= now) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [cooldownUntil, now]);
  const cooldown = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  if (game.isPending) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-12 w-full text-ink" />
        <Skeleton className="h-14 w-full text-ink" />
      </div>
    );
  }
  if (game.isError) {
    return (
      <Notice action={<SecondaryButton onClick={() => void game.refetch()}>Try again</SecondaryButton>}>
        Couldn&apos;t load Lucky Box. {errorMessage(game.error)}
      </Notice>
    );
  }

  const balance = wallet.data?.balance;
  const blocked = isPlaying || !online || cooldown > 0 || selected === null;
  const label = isPlaying
    ? retryCount > 0
      ? `Still trying… (retry ${retryCount})`
      : "Playing…"
    : cooldown > 0
      ? `Wait ${cooldown}s`
      : unconfirmed
        ? `Retry ${formatNaira(unconfirmed.stake)} play`
        : `Play ${selected !== null ? formatNaira(selected) : ""}`;

  return (
    <div className="space-y-4">
      <StakePicker
        stakes={stakes}
        value={selected}
        onChange={setStake}
        // While a play is unconfirmed, the stake is locked: the next tap must
        // be the SAME request (same key, same body) or the server says 409.
        disabled={isPlaying || unconfirmed !== null}
      />
      {unconfirmed && !isPlaying ? (
        <p className="-mt-2 text-xs text-ink-muted">
          Stake locked at {formatNaira(unconfirmed.stake)} until this play is confirmed or cancelled, so a retry can
          never become a different bet.
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => selected !== null && play(selected)}
        disabled={blocked}
        aria-disabled={blocked}
        className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand text-base font-extrabold uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
      >
        {isPlaying ? <Spinner /> : null}
        {label}
      </button>

      {/* What went wrong, in words, with the right next step. */}
      {unconfirmed && !isPlaying ? (
        <Notice
          tone="warn"
          action={<SecondaryButton onClick={discardPending}>Cancel this play</SecondaryButton>}
        >
          {error ? `${errorMessage(error, "play")} ` : "Your last play wasn't confirmed. "}
          Tap <strong>Retry</strong> to finish your {formatNaira(unconfirmed.stake)} play. If it already went
          through, you&apos;ll see that result and won&apos;t be charged again.
        </Notice>
      ) : error && !isPlaying ? (
        <Notice
          action={
            error.code === "insufficient_funds" && DEMO_TOOLS ? (
              <SecondaryButton disabled={demoFunds.isPending} onClick={() => demoFunds.mutate(5000)}>
                {demoFunds.isPending ? "Adding…" : `Add ${formatNaira(5000)} demo funds`}
              </SecondaryButton>
            ) : undefined
          }
        >
          {errorMessage(error, "play")}
          {error.code === "insufficient_funds" && balance !== undefined && selected !== null
            ? ` Your balance is ${formatNaira(balance)}; this play needs ${formatNaira(selected)}.`
            : ""}
        </Notice>
      ) : null}
      {demoFunds.isError ? <Notice>{errorMessage(demoFunds.error)}</Notice> : null}

      <ResultCard
        playing={isPlaying}
        justPlayed={result}
        lastPlay={plays.data?.pages[0]?.items[0] ?? null}
        awaitingConfirmation={unconfirmed !== null}
      />

      <div className="space-y-2 text-center text-xs text-ink-muted">
        <p>
          Payouts: {game.data.multipliers.map((m) => `${m}×`).join(" · ")} your stake. Results are decided by the server.
        </p>
        {game.data.odds?.length ? (
          <details className="mx-auto max-w-sm rounded-lg border border-line bg-card px-3 py-2 text-left">
            <summary className={`cursor-pointer font-semibold text-ink ${focusRing}`}>Odds of winning</summary>
            <ul className="mt-2 space-y-1">
              {game.data.odds.map((o) => (
                <li key={o.multiplier} className="flex justify-between tabular-nums">
                  <span>{o.multiplier}× your stake</span>
                  <span>{formatOdds(o.chance)}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-line pt-1 font-semibold tabular-nums text-ink">
                <span>Any win</span>
                <span>{formatOdds(game.data.odds.reduce((sum, o) => sum + o.chance, 0))}</span>
              </li>
            </ul>
          </details>
        ) : null}
        <p>18+ only. Play for fun, set a budget, and stop when it&apos;s spent.</p>
      </div>
    </div>
  );
}
