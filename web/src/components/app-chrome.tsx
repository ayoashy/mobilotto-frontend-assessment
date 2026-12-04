"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useOnline } from "@/hooks/use-browser";
import { setSignOutReason, tokenStore } from "@/lib/auth/token-store";
import { savePendingPlay } from "@/lib/play/pending-play";
import { applyTheme, currentTheme } from "@/lib/theme";
import { focusRing } from "./ui";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-extrabold tracking-tight text-ink">
      <span aria-hidden="true" className="grid size-7 place-items-center rounded-md bg-brand text-sm text-white">
        M
      </span>
      Mobilotto
    </span>
  );
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={() => applyTheme(currentTheme() === "dark" ? "light" : "dark")}
      className={`grid size-10 place-items-center rounded-full border border-line text-ink hover:bg-card-muted ${focusRing}`}
      aria-label="Switch between light and dark theme"
    >
      {/* Sun in dark mode, moon in light mode. CSS decides, so no hydration flicker. */}
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 dark:hidden" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="hidden size-5 dark:block" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}

export function AppHeader() {
  const router = useRouter();
  const qc = useQueryClient();
  const signOut = () => {
    setSignOutReason("signed_out");
    tokenStore.clear();
    savePendingPlay(null);
    qc.clear();
    router.replace("/sign-in");
  };
  return (
    <header className="flex items-center justify-between gap-2 py-4">
      <Logo />
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <button
          type="button"
          onClick={signOut}
          className={`min-h-10 rounded-full border border-line px-3 text-sm font-semibold text-ink hover:bg-card-muted ${focusRing}`}
        >
          Sign out
        </button>
      </div>
    </header>
  );
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="mb-3 rounded-lg bg-wallet px-4 py-2 text-center text-sm font-semibold text-wallet-ink">
      You&apos;re offline. Your balance may be out of date and plays are paused.
    </div>
  );
}

const tabs = [
  { href: "/play", label: "Play" },
  { href: "/history", label: "History" },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="sticky bottom-0 border-t border-line bg-page/95 backdrop-blur">
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 items-center justify-center text-xs font-bold uppercase tracking-widest ${
                  active ? "text-brand" : "text-ink-muted hover:text-ink"
                } ${focusRing}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
