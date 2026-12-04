// Nigerian mobile numbers: +234 + 10 digits starting 70, 71, 80, 81, 90 or 91.
// Same rule as the mock API (mock/src/phone.ts), so we never send a number
// the server will reject.

/** "0801 234 5678" / "8012345678" / "+2348012345678" → "+2348012345678", or null. */
export function normalizeNigerianPhone(input: string): string | null {
  const s = input.replace(/[\s\-().]/g, "");
  const m = /^(?:\+?234|0)?(\d{10})$/.exec(s);
  if (!m) return null;
  const national = m[1];
  return /^[789][01]\d{8}$/.test(national) ? `+234${national}` : null;
}

/** "+2348012345678" → "+234 801 234 5678" for display. */
export function formatPhone(e164: string): string {
  const n = e164.slice(4);
  return `+234 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}
