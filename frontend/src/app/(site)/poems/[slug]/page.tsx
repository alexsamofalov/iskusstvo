import type { Metadata } from "next";
import { Suspense } from "react";
import { getPoem, Poem } from "@/features/poem/poem";

export async function generateMetadata({ params }: PageProps<"/poems/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const poem = await getPoem(slug);
  return { title: poem ? [poem.title, poem.artists[0]?.name].filter(Boolean).join(" · ") : "Poem" };
}

export default function PoemPage({ params }: PageProps<"/poems/[slug]">) {
  return (
    <main className="px-5 pt-10 sm:px-8 pb-24">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <PoemFromParams params={params} />
      </Suspense>
    </main>
  );
}

async function PoemFromParams({ params }: Pick<PageProps<"/poems/[slug]">, "params">) {
  const { slug } = await params;
  return <Poem slug={slug} />;
}
