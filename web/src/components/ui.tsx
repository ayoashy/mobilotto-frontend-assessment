"use client";

import type { ReactNode } from "react";

/** Inline message box. role="alert" for errors so screen readers announce them. */
export function Notice({
  tone = "error",
  children,
  action,
}: {
  tone?: "error" | "warn" | "info";
  children: ReactNode;
  action?: ReactNode;
}) {
  const styles = {
    error: "border-brand/40 bg-brand-soft text-ink",
    warn: "border-warn/40 bg-warn-soft text-ink",
    info: "border-line bg-card-muted text-ink",
  }[tone];
  return (
    <div role={tone === "info" ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      <p>{children}</p>
      {action ? <div className="mt-2 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin ${className}`}
    />
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-current/10 motion-safe:animate-pulse ${className}`} />;
}

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export function SecondaryButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { className = "", ...rest } = props;
  return (
    <button
      type="button"
      {...rest}
      className={`min-h-10 rounded-lg border border-line bg-card px-3 text-sm font-semibold text-ink hover:bg-card-muted disabled:opacity-50 ${focusRing} ${className}`}
    />
  );
}
