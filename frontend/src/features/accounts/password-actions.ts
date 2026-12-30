"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { callApi } from "@/lib/session";
import { json, problem, text, type FormState } from "./form-state";
import { checkEmail, checkNewPassword } from "./validate";

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const values = { email: text(form, "email") };
  const email = checkEmail(values.email);
  if (email) return { fields: { email }, values };
  const response = await callApi("/auth/forgot-password", json(values));
  if (!response.ok) return { ...(await problem(response)), values };
  return { done: true, values };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const password = text(form, "password");
  const fields = checkNewPassword({ password, confirm: text(form, "confirm") });
  if (Object.keys(fields).length) return { fields };
  const response = await callApi(
    "/auth/reset-password",
    json({ token: text(form, "token"), password }),
  );
  if (!response.ok) return problem(response);
  revalidatePath("/", "layout");
  redirect("/account?reset=1");
}

/** The page of the mailed link calls this once it is open (mail scanners only fetch it). */
export async function verifyEmail(token: string): Promise<FormState> {
  const response = await callApi("/auth/verify-email", json({ token }));
  if (!response.ok) return problem(response);
  revalidatePath("/", "layout");
  return { done: true };
}

export async function resendConfirmation(): Promise<FormState> {
  const response = await callApi("/auth/verify-email/resend", { method: "POST" });
  if (!response.ok) return problem(response);
  return { done: true, message: "Sent. Look in your inbox in a minute." };
}

