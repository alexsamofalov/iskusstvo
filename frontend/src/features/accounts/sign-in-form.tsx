"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "./actions";
import { Field, FormMessage, PasswordField, SubmitButton } from "./fields";

export function SignInForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <FormMessage message={state.message ?? notice} />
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
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        error={state.fields?.password}
        required
        aside={
          <Link href="/forgot-password" className="text-[13px] text-accent hover:underline">
            Forgot password?
          </Link>
        }
      />
      <label className="flex items-center gap-3 text-[15px]">
        <input type="checkbox" name="remember" defaultChecked className="size-[18px] accent-ink" />
        Keep me signed in
      </label>
      <SubmitButton pending={pending}>Sign in</SubmitButton>
    </form>
  );
}
