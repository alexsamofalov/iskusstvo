import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/features/accounts/auth-shell";
import { AuthFormFallback, SignInScreen } from "@/features/accounts/sign-in-screen";

export const metadata: Metadata = { title: "Sign in" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthShell title="Welcome back" lead="Sign in to your galleries, likes and messages.">
      <Suspense fallback={<AuthFormFallback />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { next, error } = await searchParams;
  return <SignInScreen next={one(next)} error={one(error)} />;
}
