import type { Metadata } from "next";
import { Suspense } from "react";
import { collectionMetadata, GalleryPage, galleryTab } from "@/features/collections/collection-page";
import { GALLERY_PAGE } from "@/features/collections/limits";

export async function generateMetadata({ params }: PageProps<"/galleries/[id]">): Promise<Metadata> {
  const { id } = await params;
  // The same request as the page's "All" tab.
  const meta = await collectionMetadata(id, GALLERY_PAGE);
  if (!meta) return { title: "Gallery", robots: { index: false } };
  return {
    title: meta.title,
    description: meta.description,
    robots: meta.public ? undefined : { index: false },
    openGraph: { title: meta.title, description: meta.description, images: meta.image },
  };
}

export default function Page({ params, searchParams }: PageProps<"/galleries/[id]">) {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8">
      <Suspense fallback={<div className="h-[70vh] rounded bg-well" aria-busy="true" />}>
        <FromParams params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FromParams({
  params,
  searchParams,
}: Pick<PageProps<"/galleries/[id]">, "params" | "searchParams">) {
  const [{ id }, { show }] = await Promise.all([params, searchParams]);
  return <GalleryPage id={id} tab={galleryTab(show)} />;
}
