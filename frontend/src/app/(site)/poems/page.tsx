import type { Metadata } from "next";
import { Suspense } from "react";
import { shelfParams } from "@/features/library/shelf-params";
import { Shelf } from "@/features/library/shelf";

export const metadata: Metadata = { title: "Poetry" };

export default function PoetryPage({ searchParams }: PageProps<"/poems">) {
  return (
    <main className="mx-auto max-w-[1240px] px-5 pt-10 pb-24 sm:px-10 sm:pt-12">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/poems">, "searchParams">) {
  const { filter, page } = shelfParams(await searchParams);
  return <Shelf kind="POEM" filter={filter} page={page} />;
}
