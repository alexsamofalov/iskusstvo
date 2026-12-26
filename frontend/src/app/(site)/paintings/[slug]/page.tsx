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
    <main className="mx-auto flex max-w-[1280px] flex-col gap-12 px-5 pt-10 sm:px-8 pb-24">
      <Suspense fallback={<div className="h-[70vh] rounded bg-well" aria-busy="true" />}>
        <ArtworkFromParams params={params} />
      </Suspense>
    </main>
  );
}

async function ArtworkFromParams({ params }: Pick<PageProps<"/paintings/[slug]">, "params">) {
  const { slug } = await params;
  return <Artwork slug={slug} />;
}
