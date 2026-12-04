// JavaScript bridge to the Flutter app (stretch goal A).
//
// When the web Play screen runs inside the Flutter WebView, the app registers a
// JavaScript channel called "MobilottoApp". After each confirmed play we post
// the server's result to it, so the native app can refresh its own balance.
// In a normal browser the channel doesn't exist and this does nothing.

import type { Play } from "@/lib/api/types";

interface HostChannel {
  postMessage(message: string): void;
}

export type HostMessage = { type: "play"; play: Play } | { type: "signed_out" };

export function notifyHostApp(message: HostMessage) {
  const channel = (window as unknown as { MobilottoApp?: HostChannel }).MobilottoApp;
  try {
    channel?.postMessage(JSON.stringify(message));
  } catch {
    /* the host went away; nothing to do */
  }
}
