// Nigerian mobile numbers: +234 followed by 10 digits whose first two are
// 70, 71, 80, 81, 90 or 91 (e.g. 0803…, 0701…, 0906…, 0813…).
// Accepts "08012345678", "8012345678", "2348012345678", "+234 801 234 5678".
// Returns the E.164 form "+2348012345678", or null if it is not valid.
export function normalizeNigerianPhone(input: string): string | null {
  const s = input.replace(/[\s\-().]/g, "");
  const m = /^(?:\+?234|0)?(\d{10})$/.exec(s);
  if (!m) return null;
  const national = m[1]!;
  return /^[789][01]\d{8}$/.test(national) ? `+234${national}` : null;
}

/** "+2348012345678" → "+234 801 *** 5678" for logs. */
export function maskPhone(e164: string): string {
  return `${e164.slice(0, 4)} ${e164.slice(4, 7)} *** ${e164.slice(-4)}`;
}
