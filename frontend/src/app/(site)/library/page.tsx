import type { Metadata } from "next";
import { Suspense } from "react";
import { Library } from "@/features/library/library";
import { ContinueReading } from "@/features/reader/reading-shelf";

export const metadata: Metadata = { title: "Library" };

export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <main className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-10 sm:pt-12 pb-24">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <LibraryFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LibraryFromParams({ searchParams }: Pick<PageProps<"/library">, "searchParams">) {
  const { mood, n } = await searchParams;
  const first = typeof n === "string" && /^\d+$/.test(n) ? Math.min(96, Math.max(24, Number(n))) : 24;
  return (
    <Library
      mood={typeof mood === "string" && mood ? mood : undefined}
      first={first}
      continueReading={
        <Suspense fallback={null}>
          <ContinueReading />
        </Suspense>
      }
    />
  );
}
