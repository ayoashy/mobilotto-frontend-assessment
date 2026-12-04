// Lucky Box rules for the mock. Fixed odds: payout = stake × multiplier.
//
// The contract exposes three stakes and three multipliers. The server decides
// the outcome with crypto RNG; the client never does.

import { randomInt } from "node:crypto";

export const LUCKY_BOX = {
  stakes: [100, 200, 500],
  multipliers: [2, 5, 20],
} as const;

// Chance of each multiplier, out of OUT_OF. Anything else is a loss (×0).
// Expected payout (RTP) = 0.005×20 + 0.020×5 + 0.140×2 = 0.48 → 48% of stakes,
// below the 50% of wagers the brief makes available to pay winners.
export const OUT_OF = 1000;
export const OUTCOMES: ReadonlyArray<{ multiplier: number; weight: number }> = [
  { multiplier: 20, weight: 5 },
  { multiplier: 5, weight: 20 },
  { multiplier: 2, weight: 140 },
];

/** Returns the multiplier for one play: 0 (loss), 2, 5 or 20. */
export function drawMultiplier(roll: number = randomInt(OUT_OF)): number {
  let upTo = 0;
  for (const o of OUTCOMES) {
    upTo += o.weight;
    if (roll < upTo) return o.multiplier;
  }
  return 0;
}

export function odds() {
  const tiers = OUTCOMES.map((o) => ({
    multiplier: o.multiplier,
    probability: o.weight / OUT_OF,
  }));
  const winChance = tiers.reduce((s, t) => s + t.probability, 0);
  const rtp = tiers.reduce((s, t) => s + t.probability * t.multiplier, 0);
  return { tiers, winChance, rtp };
}
