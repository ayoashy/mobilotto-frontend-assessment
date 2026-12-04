"use client";

import { formatNaira } from "@/lib/format";

/**
 * Stake choice as a native radio group: arrow keys, Tab and screen readers
 * work out of the box. Styled as the three buttons in the design.
 */
export function StakePicker({
  stakes,
  value,
  onChange,
  disabled,
}: {
  stakes: number[];
  value: number | null;
  onChange: (stake: number) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-ink-muted">Choose a stake</legend>
      <div className="grid grid-cols-3 gap-2">
        {stakes.map((stake) => {
          const checked = value === stake;
          return (
            <label
              key={stake}
              className={`relative flex min-h-12 cursor-pointer items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${
                checked
                  ? // The locked-in stake keeps full contrast: it is the one the player is waiting on.
                    "border-brand bg-brand-soft text-brand-ink [fieldset:disabled_&]:cursor-not-allowed"
                  : "border-line bg-card text-ink hover:bg-card-muted [fieldset:disabled_&]:cursor-not-allowed [fieldset:disabled_&]:opacity-50"
              }`}
            >
              <input
                type="radio"
                name="stake"
                value={stake}
                checked={checked}
                onChange={() => onChange(stake)}
                className="sr-only"
              />
              {formatNaira(stake)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
