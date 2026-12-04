// Every amount on screen goes through formatNaira, so ₦2,500 looks the same everywhere.
const naira = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 2500 → "₦2,500". Amounts are whole Naira integers (see the API contract). */
export function formatNaira(amount: number): string {
  return naira.format(amount);
}

const playTime = new Intl.DateTimeFormat("en-NG", {
  timeZone: "Africa/Lagos",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** "2026-11-15T10:42:07Z" → "15 Nov, 11:42" (Lagos time). */
export function formatPlayTime(iso: string): string {
  return playTime.format(new Date(iso));
}
