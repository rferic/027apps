"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { BrandLogo } from "@/components/brand-logo";
import { IosInstallHint, installHintUseful } from "@/components/app/install-guide";
import { inputClass } from "@/components/ui/form";
import { signInAction } from "../actions";
import { SubmitButton } from "../submit-button";

interface LoginFormProps {
  messages?: TranslationMap;
  /** `instance.name`; the product name when the setting is missing. */
  instanceName?: string;
}

/** The install hint, kept out of `LoginForm` so its branch count stays low. */
function AppInstallHint({
  redirect,
  messages,
}: {
  redirect: string | null;
  messages: TranslationMap;
}) {
  if (!installHintUseful(redirect)) return null;
  return (
    <IosInstallHint
      labels={{
        title: t("Install 027Apps", messages),
        intro: t("In Safari, open the Share menu and choose Add to Home Screen.", messages),
        dismiss: t("Got it", messages),
      }}
    />
  );
}

/** Password field with a 44 px reveal toggle that keeps input focus and updates its label. */
function PasswordField({ messages }: { messages: TranslationMap }) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t("Password", messages)}</span>
      <span className="relative flex items-center">
        <input
          ref={passwordRef}
          id="login-password"
          type={passwordVisible ? "text" : "password"}
          name="password"
          placeholder={t("Your password", messages)}
          required
          autoComplete="current-password"
          className={`${inputClass} w-full pe-12`}
        />
        <button
          type="button"
          aria-label={
            passwordVisible ? t("Hide password", messages) : t("Show password", messages)
          }
          aria-pressed={passwordVisible}
          aria-controls="login-password"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setPasswordVisible((visible) => !visible);
            passwordRef.current?.focus();
          }}
          className="absolute end-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <svg
            aria-hidden="true"
            focusable="false"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
            <circle cx="12" cy="12" r="2.8" />
            {passwordVisible ? null : <path d="m4 4 16 16" />}
          </svg>
        </button>
      </span>
    </label>
  );
}

/**
 * Login form. Reads the auth failure from `?error=`, the forced-logout reason
 * from `?reason=access_revoked` and the notices from `?notice=` in the URL.
 * Kept in its own component so `useSearchParams()` sits inside a Suspense
 * boundary during prerendering.
 */
export function LoginForm({ messages = {}, instanceName = "027Apps" }: LoginFormProps) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const notice = searchParams.get("notice");
  const reason = searchParams.get("reason");
  const redirect = searchParams.get("redirect");
  const accessRevoked = notice === "access-revoked" || reason === "access_revoked";

  return (
    <form
      action={signInAction}
      className="flex w-full max-w-md flex-col gap-3 rounded-card border border-border bg-surface p-6"
    >
      <BrandLogo size="lg" className="mx-auto" />
      <p className="text-center text-xs text-muted-foreground">{instanceName}</p>
      <h1 className="text-lg font-semibold">{t("Welcome back", messages)}</h1>
      {redirect && <input type="hidden" name="redirect" value={redirect} />}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Email", messages)}</span>
        <input
          type="email"
          name="email"
          placeholder="admin@example.com"
          required
          autoComplete="email"
          className={inputClass}
        />
      </label>
      <PasswordField messages={messages} />

      {notice === "password-reset" && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("Your password has been changed. Sign in with the new one.", messages)}
        </p>
      )}
      {notice === "session-expired" && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("Your session has ended. Sign in again.", messages)}
        </p>
      )}
      {accessRevoked && (
        <p role="alert" className="text-xs text-destructive">
          {t("Your access has been revoked. Ask an administrator.", messages)}
        </p>
      )}
      {notice === "invitation-redeemed" && (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            "Invitation accepted. Sign in with your email and password. If you already had an account, use your existing password.",
            messages,
          )}
        </p>
      )}
      {error === "invalid_credentials" && (
        <p role="alert" className="text-xs text-destructive">
          {t("Wrong email or password", messages)}
        </p>
      )}

      {/* Sent here by the app area: the install steps are why the visitor came. */}
      <AppInstallHint redirect={redirect} messages={messages} />

      <SubmitButton label={t("Sign in", messages)} pendingLabel={t("Signing in…", messages)} />
      <Link
        href="/forgot-password"
        className="text-center text-xs font-semibold text-accent hover:underline"
      >
        {t("Forgot your password?", messages)}
      </Link>
    </form>
  );
}
