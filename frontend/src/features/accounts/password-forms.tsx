"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import type { FormState } from "./form-state";
import { Field, FormMessage, PasswordField, SubmitButton } from "./fields";
import { forgotPassword, resetPassword, verifyEmail } from "./password-actions";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(forgotPassword, {});
  if (state.done)
    return (
      <div className="flex flex-col gap-5">
        <FormMessage
          tone="ok"
          message={`If an account uses ${state.values?.email ?? "this address"}, a link to choose a new password is on its way. It works for an hour.`}
        />
        <Link href="/sign-in" className="text-[15px] font-medium text-accent hover:underline">
          ← Back to sign in
        </Link>
      </div>
    );
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <FormMessage message={state.message} />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        defaultValue={state.values?.email}
        error={state.fields?.email}
        required
      />
      <SubmitButton pending={pending}>Send me a link</SubmitButton>
      <Link href="/sign-in" className="text-[15px] text-muted hover:text-ink">
        ← Back to sign in
      </Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="token" value={token} />
      <FormMessage message={state.message} />
      {state.message?.includes("expired") && (
        <Link href="/forgot-password" className="text-[15px] font-medium text-accent hover:underline">
          Send me a new link →
        </Link>
      )}
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        error={state.fields?.password}
        required
      />
      <PasswordField
        label="Confirm password"
        name="confirm"
        autoComplete="new-password"
        error={state.fields?.confirm}
        required
      />
      <SubmitButton pending={pending}>Save and sign in</SubmitButton>
      <p className="text-[13px] leading-relaxed text-muted">
        You’ll be signed out on every other device.
      </p>
    </form>
  );
}

/**
 * One request per token, however often the effect runs (React runs it twice in development):
 * a token works once, so a second request would answer "already used".
 */
const verifications = new Map<string, Promise<FormState>>();
function verifyOnce(token: string): Promise<FormState> {
  let request = verifications.get(token);
  if (!request) {
    request = verifyEmail(token);
    verifications.set(token, request);
  }
  return request;
}

/** Sends the link's token once the page is open in a browser, and says how it went. */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<FormState | null>(null);
  useEffect(() => {
    void verifyOnce(token).then(setState);
  }, [token]);
  if (!state) return <p className="text-[15px] text-muted">Confirming…</p>;
  if (state.done)
    return (
      <div className="flex flex-col gap-5">
        <FormMessage tone="ok" message="Your email is confirmed. Thank you." />
        <Link
          href="/"
          className="flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-surface"
        >
          Go to today’s salon
        </Link>
      </div>
    );
  return (
    <div className="flex flex-col gap-5">
      <FormMessage message={state.message} />
      <p className="text-[15px] text-muted">
        Signed in? Ask for a new link on your{" "}
        <Link href="/account" className="font-medium text-accent hover:underline">
          account page
        </Link>
        .
      </p>
    </div>
  );
}
