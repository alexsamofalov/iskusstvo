import type { FieldErrors } from "./validate";

/** What a form shows after a submit: a message, problems by field, or that it worked. */
export interface FormState {
  fields?: FieldErrors;
  message?: string;
  done?: boolean;
  /** What the visitor typed, so a refused form keeps it (never a password). */
  values?: Record<string, string>;
}

export const text = (form: FormData, name: string) => String(form.get(name) ?? "");

/** The API's answer as a form state: its field errors, or a sentence for anything else. */
export async function problem(response: Response): Promise<FormState> {
  if (response.status === 429)
    return { message: "Too many tries. Wait a minute, then try again." };
  const body = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
    fields?: FieldErrors;
  };
  if (body.fields) {
    const { form, ...fields } = body.fields;
    return { fields, message: form };
  }
  const message = Array.isArray(body.message) ? body.message[0] : body.message;
  return {
    message:
      response.status >= 500 || !message ? "Something went wrong. Try again in a moment." : message,
  };
}

export const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

