import type { Metadata } from "next";
import { Suspense } from "react";
import { Gallery } from "@/features/gallery/gallery";

export const metadata: Metadata = { title: "Gallery" };

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default function GalleryPage({ searchParams }: PageProps<"/paintings">) {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-8 pb-24 sm:px-8">
      <Suspense fallback={<div className="h-[70vh] rounded bg-well" aria-busy="true" />}>
        <GalleryFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function GalleryFromParams({ searchParams }: Pick<PageProps<"/paintings">, "searchParams">) {
  const { mood, style, page } = await searchParams;
  const n = one(page);
  const number = n && /^\d{1,5}$/.test(n) ? Math.max(1, Number(n)) : 1;
  return <Gallery mood={one(mood)} style={one(style)} page={number} />;
}
