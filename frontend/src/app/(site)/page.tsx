import { Suspense } from "react";
import { parseKind } from "@/features/salon/kinds";
import { Salon, SalonFallback } from "@/features/salon/salon";
import { Welcome, WelcomeBanner } from "@/features/salon/welcome";

export default function DiscoverPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-24 px-5 pt-10 pb-24 sm:px-10 sm:pt-14">
      <Suspense fallback={<WelcomeBanner />}>
        <Welcome />
      </Suspense>
      <Suspense fallback={<SalonFallback />}>
        <SalonFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SalonFromParams({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { show, mood } = await searchParams;
  return (
    <Salon kind={parseKind(show)} mood={typeof mood === "string" && mood ? mood : undefined} />
  );
}
