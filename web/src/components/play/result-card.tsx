"use client";

import type { Play, PlayResult } from "@/lib/api/types";
import { formatNaira } from "@/lib/format";

/** "Win · ₦1,000" / "No win" plus the multiplier, as in the design's Last play card. */
function describe(play: Play) {
  return play.outcome === "win"
    ? { headline: `Win · ${formatNaira(play.payout)}`, badge: `${play.multiplier}×` }
    : { headline: "No win this time", badge: "0×" };
}

/**
 * Three gift boxes. While a play is in flight they wobble; when the result
 * arrives the middle lid lifts and the result pops in. All motion lives in
 * CSS behind `prefers-reduced-motion: no-preference`, so players who asked
 * for less motion just see the result appear.
 */
function Boxes({ state, play }: { state: "playing" | "revealed"; play?: Play }) {
  const win = play?.outcome === "win";
  return (
    <div className="flex items-end justify-center gap-4 py-2" aria-hidden="true">
      {[0, 1, 2].map((i) => {
        const isOpened = state === "revealed" && i === 1;
        return (
          <div
            key={i}
            className={`relative ${state === "playing" ? "anim-wobble" : ""}`}
            style={state === "playing" ? { animationDelay: `${i * 0.12}s` } : undefined}
          >
            <div
              className={`h-3 w-14 rounded-sm ${isOpened ? "anim-lid" : ""} ${i === 1 ? "bg-brand" : "bg-ink-muted/60"}`}
              style={{ transformOrigin: "left bottom" }}
            />
            <div
              className={`mt-0.5 grid h-11 w-12 translate-x-1 place-items-center rounded-b-md text-sm font-extrabold ${
                i === 1 ? "bg-brand/85 text-white" : "bg-ink-muted/40 text-transparent"
              }`}
            >
              {isOpened ? <span className="anim-reveal">{win ? `${play!.multiplier}×` : "–"}</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ResultCard({
  playing,
  justPlayed,
  lastPlay,
  awaitingConfirmation = false,
}: {
  playing: boolean;
  /** The result of a play made on this screen (animates). */
  justPlayed: PlayResult | null;
  /** The newest play from history, shown when nothing was played yet this visit. */
  lastPlay: Play | null;
  /**
   * A play was sent but not confirmed. What we show is then the previous
   * CONFIRMED play, and the heading says so, so it doesn't read as the
   * outcome of the play the player is waiting on.
   */
  awaitingConfirmation?: boolean;
}) {
  const shown = justPlayed ?? lastPlay;
  const d = shown ? describe(shown) : null;

  return (
    <section aria-labelledby="last-play-label" className="rounded-2xl border border-dashed border-line bg-card p-4">
      {playing ? (
        <Boxes state="playing" />
      ) : justPlayed ? (
        // key = play_id: a new play remounts this, so the animation runs again.
        <Boxes key={justPlayed.play_id} state="revealed" play={justPlayed} />
      ) : null}

      <h2 id="last-play-label" className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-ink-muted">
        {awaitingConfirmation ? "Previous confirmed play" : "Last play"}
      </h2>

      {/* Announced to screen readers when it changes. */}
      <div aria-live="polite" aria-atomic="true">
        {playing ? (
          <p className="mt-1 font-bold text-ink">Opening your boxes…</p>
        ) : d && shown ? (
          <div key={shown.play_id} className={`mt-1 flex items-center justify-between gap-3 ${justPlayed ? "anim-reveal" : ""}`}>
            <p className="font-extrabold text-ink">
              {d.headline}
              <span className="block text-xs font-normal text-ink-muted">
                Stake {formatNaira(shown.stake)} · balance after {formatNaira(shown.balance_after)}
              </span>
            </p>
            <span className={`text-xl font-extrabold ${shown.outcome === "win" ? "text-brand" : "text-ink-muted"}`}>
              {d.badge}
            </span>
          </div>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">Your first result will show here.</p>
        )}
        {!playing && justPlayed?.replayed ? (
          <p className="mt-2 text-xs text-ink-muted" data-testid="replayed-note">
            Your earlier tap had already gone through. This is that same play. You were not charged again.
          </p>
        ) : null}
      </div>
    </section>
  );
}
