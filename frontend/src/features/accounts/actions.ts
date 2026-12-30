"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { callApi } from "@/lib/session";
import { json, problem, text, type FormState } from "./form-state";
import { checkSignIn, checkSignUp, safeNext } from "./validate";

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    name: text(form, "name"),
    email: text(form, "email"),
    country: text(form, "country"),
  };
  const fields = checkSignUp({
    ...values,
    password: text(form, "password"),
    confirm: text(form, "confirm"),
  });
  if (Object.keys(fields).length) return { fields, values };
  const response = await callApi(
    "/auth/sign-up",
    json({ ...values, country: values.country || null, password: text(form, "password") }),
  );
  if (!response.ok) return { ...(await problem(response)), values };
  revalidatePath("/", "layout");
  redirect(safeNext(form.get("next")));
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const values = { email: text(form, "email") };
  const fields = checkSignIn({ ...values, password: text(form, "password") });
  if (Object.keys(fields).length) return { fields, values };
  const response = await callApi(
    "/auth/sign-in",
    json({
      email: values.email,
      password: text(form, "password"),
      remember: form.get("remember") === "on",
    }),
  );
  if (!response.ok) return { ...(await problem(response)), values };
  revalidatePath("/", "layout");
  redirect(safeNext(form.get("next")));
}

export async function signOut(): Promise<void> {
  await callApi("/auth/sign-out", { method: "POST" });
  revalidatePath("/", "layout");
  redirect("/");
}

