import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/accounts/auth-shell";
import { FormMessage } from "@/features/accounts/fields";
import { ResetPasswordForm } from "@/features/accounts/password-forms";
import { AuthFormFallback } from "@/features/accounts/sign-in-screen";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthShell title="Choose a new password">
      <Suspense fallback={<AuthFormFallback />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/reset-password">, "searchParams">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token)
    return (
      <div className="flex flex-col gap-5">
        <FormMessage message="This link is incomplete. Open the one in your mail again, or ask for a new one." />
        <Link href="/forgot-password" className="text-[15px] font-medium text-accent hover:underline">
          Send me a new link →
        </Link>
      </div>
    );
  return <ResetPasswordForm token={token} />;
}
