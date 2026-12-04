/**
 * Demo-only helpers (the OTP hint and "Add demo funds", which calls the mock's
 * POST /dev/deposit). OPT-IN: a build shows them only with
 * NEXT_PUBLIC_DEMO_TOOLS=true. The local runners (`npm run dev` / `npm run demo`
 * and Playwright) set it; a production build that forgets the variable must not
 * show a free-money button or the OTP code.
 */
export const DEMO_TOOLS = process.env.NEXT_PUBLIC_DEMO_TOOLS === "true";
