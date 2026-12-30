import { Suspense } from "react";
import { ForYou, ForYouFallback } from "@/features/for-you/for-you";
import { parseKind } from "@/features/salon/kinds";
import { Salon, SalonFallback } from "@/features/salon/salon";
import { Welcome, WelcomeBanner } from "@/features/salon/welcome";
import { parseLength } from "@/lib/reading-length";

export default function DiscoverPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-24 px-5 pt-10 pb-24 sm:px-10 sm:pt-14">
      <Suspense fallback={<WelcomeBanner />}>
        <Welcome />
      </Suspense>
      <Suspense fallback={<SalonFallback />}>
        <SalonFromParams searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ForYouFallback />}>
        <ForYouFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SalonFromParams({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { show, mood, length } = await searchParams;
  return (
    <Salon
      kind={parseKind(show)}
      mood={typeof mood === "string" && mood ? mood : undefined}
      length={parseLength(length)}
    />
  );
}

async function ForYouFromParams({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  return <ForYou length={parseLength((await searchParams).length)} />;
}
