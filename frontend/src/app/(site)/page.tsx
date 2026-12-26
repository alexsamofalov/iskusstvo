import { Suspense } from "react";
import { parseKind } from "@/features/salon/kinds";
import { Salon, SalonFallback } from "@/features/salon/salon";
import { Welcome } from "@/features/salon/welcome";

export default function DiscoverPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-24 px-10 pt-14 pb-24">
      <Welcome />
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
