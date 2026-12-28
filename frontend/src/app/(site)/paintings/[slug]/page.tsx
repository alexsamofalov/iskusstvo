import type { Metadata } from "next";
import { Suspense } from "react";
import { Artwork, paintingTitle } from "@/features/artwork/artwork";

export async function generateMetadata({
  params,
}: PageProps<"/paintings/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: (await paintingTitle(slug)) ?? "Painting" };
}

export default function PaintingPage({ params }: PageProps<"/paintings/[slug]">) {
  return (
    <main className="flex flex-col pb-24">
      <Suspense fallback={<div className="mx-3 mt-4 h-[calc(100svh-11.5rem)] rounded bg-well sm:mx-6 sm:mt-6" aria-busy="true" />}>
        <ArtworkFromParams params={params} />
      </Suspense>
    </main>
  );
}

async function ArtworkFromParams({ params }: Pick<PageProps<"/paintings/[slug]">, "params">) {
  const { slug } = await params;
  return <Artwork slug={slug} />;
}
