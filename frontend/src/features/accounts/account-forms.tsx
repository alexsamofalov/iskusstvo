"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { changePassword, removeAvatar, updateProfile, uploadAvatar } from "./account-actions";
import { Avatar } from "./avatar";
import { Field, FormMessage, PasswordField, SubmitButton } from "./fields";
import type { FormState } from "./form-state";
import { resendConfirmation } from "./password-actions";
import { CountrySelect } from "./sign-up-form";

/** The picture: choosing a file uploads it at once, with a preview meanwhile. */
export function AvatarForm({ name, avatar }: { name: string; avatar: string | null }) {
  const [state, action, pending] = useActionState(uploadAvatar, {});
  const [preview, setPreview] = useState<string | null>(null);
  const [removing, startRemoving] = useTransition();
  const [removeState, setRemoveState] = useState<FormState>({});
  const form = useRef<HTMLFormElement>(null);
  const shown = pending ? (preview ?? avatar) : avatar;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <Avatar name={name} src={shown} size={88} />
      <form ref={form} action={action} className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2.5">
          <label className="inline-flex h-11 cursor-pointer items-center rounded-full border border-line-strong px-5 text-sm font-medium hover:border-ink">
            {pending ? "Uploading…" : avatar ? "Change picture" : "Upload a picture"}
            <input
              type="file"
              name="avatar"
              accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setPreview(URL.createObjectURL(file));
                form.current?.requestSubmit();
              }}
            />
          </label>
          {avatar && (
            <button
              type="button"
              disabled={removing || pending}
              onClick={() => startRemoving(async () => setRemoveState(await removeAvatar()))}
              className="h-11 px-3 text-sm text-muted hover:text-ink disabled:opacity-60"
            >
              {removing ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
        <p className="text-[13px] text-muted">JPEG, PNG, WebP or AVIF, up to 5 MB.</p>
        <FormMessage message={state.message ?? removeState.message} />
      </form>
    </div>
  );
}

export function ProfileForm({ name, country }: { name: string; country: string | null }) {
  const [state, action, pending] = useActionState(updateProfile, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <Field
        label="Name"
        name="name"
        autoComplete="name"
        defaultValue={state.values?.name ?? name}
        error={state.fields?.name}
        maxLength={80}
        required
      />
      <CountrySelect defaultValue={state.values?.country ?? country} error={state.fields?.country} />
      <FormMessage message={state.message} tone={state.done ? "ok" : "danger"} />
      <div className="w-40">
        <SubmitButton pending={pending}>Save</SubmitButton>
      </div>
    </form>
  );
}

/** Change the password, or set the first one of an account made with Google. */
export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, action, pending] = useActionState(changePassword, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      key={state.done ? "done" : "editing"}
      action={action}
      noValidate
      className="flex flex-col gap-5"
    >
      {!hasPassword && (
        <p className="text-[15px] text-muted">
          You signed up with Google. Set a password to sign in with your email too.
        </p>
      )}
      {hasPassword && (
        <PasswordField
          label="Current password"
          name="current"
          autoComplete="current-password"
          error={state.fields?.current}
          required
        />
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
        label="Confirm new password"
        name="confirm"
        autoComplete="new-password"
        error={state.fields?.confirm}
        required
      />
      <FormMessage message={state.message} tone={state.done ? "ok" : "danger"} />
      <div className="w-56">
        <SubmitButton pending={pending}>{hasPassword ? "Change password" : "Set password"}</SubmitButton>
      </div>
    </form>
  );
}

/** "Not confirmed yet": sends the link again. */
export function ResendConfirmation() {
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  if (state.done) return <span className="text-sm">{state.message}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setState(await resendConfirmation()))}
        className="text-sm font-semibold underline underline-offset-4 disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send the link again"}
      </button>
      {state.message && <span className="text-sm text-danger">{state.message}</span>}
    </span>
  );
}
