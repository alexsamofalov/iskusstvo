import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const email = z
  .string()
  .trim()
  .max(254, 'That address is too long')
  .pipe(z.email('Enter a valid email address'));
export const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');
export const name = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(80, 'Use at most 80 characters');
export const country = z
  .string()
  .regex(/^[A-Z]{2}$/, 'Choose a country from the list')
  .nullish()
  .transform((v) => v ?? null);

export const signUpSchema = z.object({ name, email, country, password });
export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(4096),
  remember: z.boolean().default(true),
});

const token = z.string().min(16).max(512);
export const tokenSchema = z.object({ token });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token, password });

export const profileSchema = z.object({ name, country });
export const changePasswordSchema = z.object({
  /** Needed when the account has a password the owner knows. */
  current: z.string().max(4096).optional(),
  password,
});

/** A 400 the forms can show next to each field: `{ fields: { email: "…" } }`. */
interface Issue {
  message: string;
  path?: readonly (PropertyKey | { key: PropertyKey })[] | undefined;
}

export function fieldErrors(issues: readonly Issue[]) {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key =
      issue.path?.map((p) => (typeof p === 'object' ? p.key : p)).join('.') ||
      'form';
    fields[String(key)] ??= issue.message;
  }
  return new BadRequestException({ message: 'Check the form', fields });
}
