"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useOnline } from "@/hooks/use-browser";
import { requestOtp, verifyOtp } from "@/lib/api/endpoints";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { clearSignOutReason, peekSignOutReason, tokenStore, type SignOutReason } from "@/lib/auth/token-store";
import { formatPhone, normalizeNigerianPhone } from "@/lib/phone";
import { DEMO_TOOLS } from "@/lib/demo";
import { Notice, Spinner, focusRing } from "../ui";

const RESEND_SECONDS = 30;
const SHOW_DEMO_HINT = DEMO_TOOLS;

const inputClass = `mt-1 block min-h-12 w-full rounded-xl border border-line bg-card px-4 text-lg text-ink placeholder:text-ink-muted/70 aria-[invalid=true]:border-brand ${focusRing}`;
const primaryClass = `flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand font-extrabold text-white hover:bg-brand-ink disabled:opacity-60 ${focusRing}`;

export function SignInForm() {
  const router = useRouter();
  const online = useOnline();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState<string | null>(null); // normalised +234…
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0); // set from event handlers/effects, never during render
  const [reason, setReason] = useState<SignOutReason | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const phoneId = useId();
  const codeId = useId();

  useEffect(() => {
    // Read-only, so React running this effect twice (dev Strict Mode) is harmless.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync from sessionStorage after mount
    setReason(peekSignOutReason());
    if (tokenStore.get()) router.replace("/play"); // already signed in
  }, [router]);

  useEffect(() => {
    if (resendAt <= now) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [resendAt, now]);
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const request = useMutation<void, ApiError, string>({
    mutationFn: requestOtp,
    onSuccess: () => {
      setStep("code");
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      setNow(Date.now());
      setTimeout(() => codeRef.current?.focus(), 0);
    },
    onError: (err) => {
      if (err.code === "rate_limited" && err.retryAfterSeconds) {
        setResendAt(Date.now() + err.retryAfterSeconds * 1000);
        setNow(Date.now());
      }
    },
  });

  const verify = useMutation<{ token: string }, ApiError, { phone: string; code: string }>({
    mutationFn: ({ phone, code }) => verifyOtp(phone, code),
    onSuccess: ({ token }) => {
      tokenStore.set(token);
      router.replace("/play");
    },
  });

  function submitPhone(e: FormEvent) {
    e.preventDefault();
    const e164 = normalizeNigerianPhone(phoneInput);
    if (!e164) {
      // Validate BEFORE sending: no request for a number the server will reject.
      setPhoneError("Enter a valid Nigerian mobile number, e.g. 0801 234 5678.");
      return;
    }
    setPhoneError(null);
    setPhone(e164);
    clearSignOutReason();
    setReason(null);
    request.mutate(e164);
  }

  function submitCode(e: FormEvent) {
    e.preventDefault();
    if (phone && /^\d{6}$/.test(code)) verify.mutate({ phone, code });
  }

  return (
    <div className="space-y-5">
      {reason === "expired" ? (
        <Notice tone="warn">Your session ended. Please sign in again.</Notice>
      ) : reason === "signed_out" ? (
        <Notice tone="info">You&apos;ve signed out.</Notice>
      ) : null}
      {!online ? <Notice tone="warn">You&apos;re offline. Connect to the internet to sign in.</Notice> : null}

      {step === "phone" ? (
        <form onSubmit={submitPhone} noValidate className="space-y-4">
          <div>
            <label htmlFor={phoneId} className="text-sm font-semibold text-ink">
              Phone number
            </label>
            <input
              id={phoneId}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0801 234 5678"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={`${phoneId}-hint ${phoneId}-error`}
              className={inputClass}
            />
            <p id={`${phoneId}-hint`} className="mt-1 text-xs text-ink-muted">
              Nigerian mobile number. We&apos;ll text you a 6-digit code.
            </p>
            <p id={`${phoneId}-error`} role="alert" className="mt-1 text-sm font-semibold text-brand-ink">
              {phoneError ?? (request.error ? errorMessage(request.error) : "")}
            </p>
          </div>
          <button type="submit" disabled={request.isPending || !online || resendIn > 0} className={primaryClass}>
            {request.isPending ? <Spinner /> : null}
            {resendIn > 0 ? `Try again in ${resendIn}s` : "Send code"}
          </button>
          <p className="text-xs text-ink-muted">You must be 18 or older to play.</p>
        </form>
      ) : (
        <form onSubmit={submitCode} noValidate className="space-y-4">
          <p className="text-sm text-ink">
            We sent a 6-digit code to <strong className="whitespace-nowrap">{phone ? formatPhone(phone) : ""}</strong>.{" "}
            <button
              type="button"
              className={`font-semibold text-brand-ink underline ${focusRing}`}
              onClick={() => {
                setStep("phone");
                setCode("");
                verify.reset();
              }}
            >
              Change number
            </button>
          </p>
          <div>
            <label htmlFor={codeId} className="text-sm font-semibold text-ink">
              6-digit code
            </label>
            <input
              ref={codeRef}
              id={codeId}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              placeholder="••••••"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              aria-invalid={verify.isError ? true : undefined}
              aria-describedby={`${codeId}-error`}
              className={`${inputClass} tracking-[0.5em]`}
            />
            <p id={`${codeId}-error`} role="alert" className="mt-1 text-sm font-semibold text-brand-ink">
              {verify.error ? errorMessage(verify.error) : ""}
            </p>
            {SHOW_DEMO_HINT ? <p className="text-xs text-ink-muted">Demo: the mock&apos;s code is 123456.</p> : null}
          </div>
          <button type="submit" disabled={verify.isPending || code.length !== 6 || !online} className={primaryClass}>
            {verify.isPending ? <Spinner /> : null}
            Sign in
          </button>
          <button
            type="button"
            disabled={resendIn > 0 || request.isPending}
            onClick={() => phone && request.mutate(phone)}
            className={`w-full text-sm font-semibold text-brand-ink disabled:text-ink-muted ${focusRing}`}
          >
            {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
          </button>
        </form>
      )}
    </div>
  );
}
