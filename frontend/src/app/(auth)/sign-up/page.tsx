import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/features/accounts/auth-shell";
import { AuthFormFallback, SignUpScreen } from "@/features/accounts/sign-in-screen";

export const metadata: Metadata = { title: "Create an account" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <AuthShell title="Join pagesiq" lead="Like and save works, and build galleries of your own.">
      <Suspense fallback={<AuthFormFallback />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/sign-up">, "searchParams">) {
  const { next } = await searchParams;
  return <SignUpScreen next={one(next)} />;
}
