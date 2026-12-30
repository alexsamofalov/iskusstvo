import type { Metadata } from "next";
import { Suspense } from "react";
import { Listen } from "@/features/music/listen";
import { parseCentury, parseSlug } from "@/lib/filters";
import { parseQuery } from "@/lib/search";

export const metadata: Metadata = { title: "Listen" };

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default function MusicPage({ searchParams }: PageProps<"/music">) {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-10 sm:px-8 sm:pt-12 pb-24">
      <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
        <ListenFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ListenFromParams({ searchParams }: Pick<PageProps<"/music">, "searchParams">) {
  const { mood, composer, country, century, q } = await searchParams;
  return (
    <Listen
      mood={one(mood)}
      composer={one(composer)}
      country={parseSlug(country)}
      century={parseCentury(century)}
      q={parseQuery(q)}
    />
  );
}
