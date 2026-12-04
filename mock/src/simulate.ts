// Lucky Box odds + simulator: `npm run simulate -- 1000000`
// Prints the exact odds, then plays N games with the same drawMultiplier the mock uses.

import { LUCKY_BOX, drawMultiplier, odds } from "./game.ts";

const plays = Number(process.argv[2] ?? 200_000);
const stake = LUCKY_BOX.stakes[0];
const fmt = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

const o = odds();
console.log(`Lucky Box odds (fixed odds, payout = stake × multiplier)`);
for (const t of o.tiers) {
  console.log(`  ×${String(t.multiplier).padEnd(3)} chance ${pct(t.probability).padStart(7)}  (1 in ${(1 / t.probability).toFixed(1)})  adds ${pct(t.probability * t.multiplier)} RTP`);
}
console.log(`  win chance ${pct(o.winChance)} (1 in ${(1 / o.winChance).toFixed(2)}) · RTP ${pct(o.rtp)} (must be < 50%)\n`);

const counts = new Map<number, number>();
let staked = 0;
let paid = 0;
for (let i = 0; i < plays; i++) {
  const m = drawMultiplier();
  counts.set(m, (counts.get(m) ?? 0) + 1);
  staked += stake;
  paid += stake * m;
}
console.log(`Simulated ${plays.toLocaleString("en-NG")} plays at ${fmt(stake)}`);
for (const m of [20, 5, 2, 0]) {
  console.log(`  ×${String(m).padEnd(3)} ${String(counts.get(m) ?? 0).padStart(8)} plays (${pct((counts.get(m) ?? 0) / plays)})`);
}
console.log(`  staked ${fmt(staked)} · paid ${fmt(paid)} · RTP ${pct(paid / staked)} · pool share (50%) ${fmt(staked / 2)} · left in pool ${fmt(staked / 2 - paid)}`);
