import { isCountry } from "@/lib/countries";

/** A form's problems, by field: shown under each one. `form` is for the form as a whole. */
export type FieldErrors = Partial<Record<string, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkEmail(email: string): string | undefined {
  const value = email.trim();
  if (!value) return "Enter your email";
  if (value.length > 254 || !EMAIL.test(value)) return "Enter a valid email address";
}

export function checkPassword(password: string): string | undefined {
  if (password.length < 8) return "Use at least 8 characters";
  if (password.length > 128) return "Use at most 128 characters";
}

export function checkName(name: string): string | undefined {
  const value = name.trim();
  if (!value) return "Enter your name";
  if ([...value].length > 80) return "Use at most 80 characters";
}

export function checkCountry(country: string): string | undefined {
  if (country && !isCountry(country)) return "Choose a country from the list";
}

/** Drops the fields without a problem; an empty result means the form is fine. */
function only(errors: FieldErrors): FieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}

export function checkSignUp(form: {
  name: string;
  email: string;
  country: string;
  password: string;
  confirm: string;
}): FieldErrors {
  return only({
    name: checkName(form.name),
    email: checkEmail(form.email),
    country: checkCountry(form.country),
    password: checkPassword(form.password),
    confirm: form.confirm !== form.password ? "The passwords don’t match" : undefined,
  });
}

export function checkSignIn(form: { email: string; password: string }): FieldErrors {
  return only({
    email: checkEmail(form.email),
    password: form.password ? undefined : "Enter your password",
  });
}

export function checkNewPassword(form: { password: string; confirm: string }): FieldErrors {
  return only({
    password: checkPassword(form.password),
    confirm: form.confirm !== form.password ? "The passwords don’t match" : undefined,
  });
}

/** A path on this site to go to after signing in, else the home page. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
}
