import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistPage, artistTitle } from "@/features/artist/artist";

export async function generateMetadata({ params }: PageProps<"/artists/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: (await artistTitle(slug)) ?? "Artist" };
}

export default function Page({ params, searchParams }: PageProps<"/artists/[slug]">) {
  return (
    <main className="mx-auto max-w-[1240px] px-5 pt-10 pb-24 sm:px-10 sm:pt-14">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <ArtistFromParams params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ArtistFromParams({
  params,
  searchParams,
}: Pick<PageProps<"/artists/[slug]">, "params" | "searchParams">) {
  const [{ slug }, { show }] = await Promise.all([params, searchParams]);
  return <ArtistPage slug={slug} show={typeof show === "string" ? show : undefined} />;
}
