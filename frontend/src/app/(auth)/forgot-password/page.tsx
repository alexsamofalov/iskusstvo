import type { Metadata } from "next";
import { AuthShell } from "@/features/accounts/auth-shell";
import { ForgotPasswordForm } from "@/features/accounts/password-forms";

export const metadata: Metadata = { title: "Forgot your password?" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      lead="Tell us your email, and we’ll send you a link to choose a new one."
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
