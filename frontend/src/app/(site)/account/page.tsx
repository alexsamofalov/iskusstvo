import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountFallback, AccountPage } from "@/features/accounts/account-page";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

export default function Page({ searchParams }: PageProps<"/account">) {
  return (
    <main className="mx-auto max-w-[960px] px-5 pt-12 pb-24 sm:px-8">
      <Suspense fallback={<AccountFallback />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const { reset, error } = await searchParams;
  return <AccountPage notice={reset ? "reset" : typeof error === "string" ? error : undefined} />;
}
