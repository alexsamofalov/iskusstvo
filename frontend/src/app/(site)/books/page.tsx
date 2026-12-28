import type { Metadata } from "next";
import { Suspense } from "react";
import { shelfParams } from "@/features/library/shelf-params";
import { Shelf } from "@/features/library/shelf";
import { ContinueReading } from "@/features/reader/reading-shelf";

export const metadata: Metadata = { title: "Books" };

export default function BooksPage({ searchParams }: PageProps<"/books">) {
  return (
    <main className="mx-auto max-w-[1240px] px-5 pt-10 pb-24 sm:px-10 sm:pt-12">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <FromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FromParams({ searchParams }: Pick<PageProps<"/books">, "searchParams">) {
  const { filter, page } = shelfParams(await searchParams);
  return (
    <Shelf
      kind="NOVEL"
      filter={filter}
      page={page}
      above={
        page === 1 && (
          <Suspense fallback={null}>
            <ContinueReading />
          </Suspense>
        )
      }
    />
  );
}
