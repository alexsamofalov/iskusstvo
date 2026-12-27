"use client";

import { useActionState } from "react";
import { COUNTRIES } from "@/lib/countries";
import { signUp } from "./actions";
import { Field, FieldError, FormMessage, PasswordField, SubmitButton } from "./fields";

export function SignUpForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signUp, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <FormMessage message={state.message} />
      <Field
        label="Name"
        name="name"
        autoComplete="name"
        defaultValue={state.values?.name}
        error={state.fields?.name}
        maxLength={80}
        required
      />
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
      <CountrySelect defaultValue={state.values?.country} error={state.fields?.country} />
      <PasswordField
        label="Password"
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
      <SubmitButton pending={pending}>Create account</SubmitButton>
      <p className="text-[13px] leading-relaxed text-muted">
        We’ll send you a link to confirm your email. Your account works right away.
      </p>
    </form>
  );
}

/** The optional country, by its English name. */
export function CountrySelect({
  defaultValue,
  error,
}: {
  defaultValue?: string | null;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="country" className="text-sm font-medium">
        Country <span className="font-normal text-muted">(optional)</span>
      </label>
      <select
        // A form action resets the form to the defaults the select mounted with: a new default
        // (the country just saved) needs a new select.
        key={defaultValue ?? ""}
        id="country"
        name="country"
        defaultValue={defaultValue ?? ""}
        autoComplete="country"
        className={`h-12 w-full rounded-lg border bg-surface px-3.5 text-[15px] outline-none focus:border-ink ${
          error ? "border-danger" : "border-line-strong"
        }`}
      >
        <option value="">—</option>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
      <FieldError error={error} />
    </div>
  );
}
