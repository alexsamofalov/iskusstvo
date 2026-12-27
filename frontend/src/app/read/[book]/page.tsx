import type { Metadata } from "next";
import { Suspense } from "react";
import { bookTitle, Reader } from "@/features/reader/reader";

export async function generateMetadata({ params }: PageProps<"/read/[book]">): Promise<Metadata> {
  const { book } = await params;
  return { title: (await bookTitle(book)) ?? "Reading" };
}

export default function ReadPage({ params, searchParams }: PageProps<"/read/[book]">) {
  return (
    <Suspense fallback={<div className="min-h-screen" aria-busy="true" />}>
      <ReaderFromParams params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ReaderFromParams({
  params,
  searchParams,
}: Pick<PageProps<"/read/[book]">, "params" | "searchParams">) {
  const { book } = await params;
  const { c } = await searchParams;
  const chapter = typeof c === "string" && /^\d{1,4}$/.test(c) ? Number(c) : undefined;
  return <Reader slug={book} chapter={chapter} />;
}
