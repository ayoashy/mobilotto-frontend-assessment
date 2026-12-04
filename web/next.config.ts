import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The Android emulator reaches this Mac at 10.0.2.2 (Flutter WebView, stretch goal A).
  allowedDevOrigins: ["10.0.2.2"],
  // Hide the dev-mode badge when taking screenshots (see playwright.config.ts).
  devIndicators: process.env.HIDE_DEV_INDICATOR === "1" ? false : undefined,
  // Security headers on every page.
  // - frame-ancestors 'none' / X-Frame-Options: a one-tap "Play ₦500" button
  //   must not be framable by another site (clickjacking a real-money bet).
  //   The Flutter app loads the page top-level in a WebView, not in a frame.
  // - No script/connect CSP yet: the API host is derived at runtime (localhost
  //   on the Mac, 10.0.2.2 in the emulator). Production would pin both.
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  turbopack: {
    // Pin the project root to this folder (otherwise a stray lockfile higher
    // up, e.g. in the home directory, can be picked as the root).
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
