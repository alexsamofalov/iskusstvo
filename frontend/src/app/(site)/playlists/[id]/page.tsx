import type { Metadata } from "next";
import { Suspense } from "react";
import { collectionMetadata, PlaylistPage } from "@/features/collections/collection-page";

export async function generateMetadata({ params }: PageProps<"/playlists/[id]">): Promise<Metadata> {
  const { id } = await params;
  const meta = await collectionMetadata(id);
  if (!meta) return { title: "Playlist", robots: { index: false } };
  return {
    title: meta.title,
    description: meta.description,
    robots: meta.public ? undefined : { index: false },
    openGraph: { title: meta.title, description: meta.description },
  };
}

export default function Page({ params }: PageProps<"/playlists/[id]">) {
  return (
    <main className="mx-auto max-w-[960px] px-5 pt-12 pb-24 sm:px-8">
      <Suspense fallback={<div className="h-[60vh] rounded bg-well" aria-busy="true" />}>
        <FromParams params={params} />
      </Suspense>
    </main>
  );
}

async function FromParams({ params }: Pick<PageProps<"/playlists/[id]">, "params">) {
  const { id } = await params;
  return <PlaylistPage id={id} />;
}
