"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

const input =
  "h-12 w-full rounded-lg border bg-surface px-4 text-[15px] outline-none placeholder:text-subtle focus:border-ink";

/** A labelled input with its problem underneath. */
export function Field({
  label,
  error,
  aside,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  /** Beside the label, such as "Forgot password?". */
  aside?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${input} ${error ? "border-danger" : "border-line-strong"}`}
        {...props}
      />
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

/** A password input with Show / Hide. */
export function PasswordField({
  label,
  error,
  aside,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; aside?: ReactNode }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${input} pr-16 ${error ? "border-danger" : "border-line-strong"}`}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-pressed={shown}
          aria-controls={id}
          className="absolute inset-y-0 right-0 px-4 text-sm font-medium text-accent"
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

export function FieldError({ id, error }: { id?: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="text-[13px] text-danger">
      {error}
    </p>
  );
}

/** A message for the form as a whole: a problem, or good news. */
export function FormMessage({ message, tone = "danger" }: { message?: string; tone?: "danger" | "ok" }) {
  if (!message) return null;
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-lg px-4 py-3 text-sm ${
        tone === "danger" ? "bg-danger/10 text-danger" : "bg-chip text-ink"
      }`}
    >
      {message}
    </p>
  );
}

/** The black button of a form; says so while it works. */
export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="h-12 w-full rounded-full bg-ink text-[15px] font-semibold text-surface disabled:opacity-60"
    >
      {pending ? "One moment…" : children}
    </button>
  );
}
