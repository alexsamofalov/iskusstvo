"use server";

import { revalidatePath } from "next/cache";
import { callApi } from "@/lib/session";
import { json, problem, text, type FormState } from "./form-state";
import { checkCountry, checkName, checkNewPassword } from "./validate";

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const values = { name: text(form, "name"), country: text(form, "country") };
  const fields = Object.fromEntries(
    Object.entries({ name: checkName(values.name), country: checkCountry(values.country) }).filter(
      ([, m]) => m,
    ),
  );
  if (Object.keys(fields).length) return { fields, values };
  const response = await callApi("/account/profile", {
    ...json({ name: values.name, country: values.country || null }),
    method: "PATCH",
  });
  if (!response.ok) return { ...(await problem(response)), values };
  revalidatePath("/", "layout");
  return { done: true, message: "Saved", values };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const password = text(form, "password");
  const fields = checkNewPassword({ password, confirm: text(form, "confirm") });
  if (Object.keys(fields).length) return { fields };
  const current = form.get("current");
  const response = await callApi(
    "/account/password",
    json({ password, ...(current !== null && { current: String(current) }) }),
  );
  if (!response.ok) return problem(response);
  revalidatePath("/account");
  return { done: true, message: "Password changed. You’re signed out everywhere else." };
}

/** Up to 5 MB (next.config's bodySizeLimit leaves room for the form around it). */
export async function uploadAvatar(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose a picture" };
  if (file.size > 5 * 1024 * 1024) return { message: "Use a picture of at most 5 MB" };
  const body = new FormData();
  body.set("avatar", file, file.name);
  const response = await callApi("/account/avatar", { method: "POST", body });
  if (!response.ok) return problem(response);
  revalidatePath("/", "layout");
  return { done: true };
}

export async function removeAvatar(): Promise<FormState> {
  const response = await callApi("/account/avatar", { method: "DELETE" });
  if (!response.ok) return problem(response);
  revalidatePath("/", "layout");
  return { done: true };
}
