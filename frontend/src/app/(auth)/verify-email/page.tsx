import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/features/accounts/auth-shell";
import { FormMessage } from "@/features/accounts/fields";
import { VerifyEmail } from "@/features/accounts/password-forms";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

export default function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  return (
    <AuthShell title="Confirm your email">
      <Suspense fallback={<p className="text-[15px] text-muted">Confirming…</p>}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/verify-email">, "searchParams">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token)
    return <FormMessage message="This link is incomplete. Open the one in your mail again." />;
  return <VerifyEmail token={token} />;
}
