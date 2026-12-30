import type { Metadata } from "next";
import { Suspense } from "react";
import { You, YouFallback, youParams } from "@/features/you/you";

export const metadata: Metadata = { title: "You", robots: { index: false } };

export default function Page({ searchParams }: PageProps<"/you">) {
  return (
    <main className="mx-auto max-w-[1216px] px-5 pt-12 pb-24 sm:px-8">
      <Suspense fallback={<YouFallback />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/you">, "searchParams">) {
  return <You params={youParams(await searchParams)} />;
}
