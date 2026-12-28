import Link from "next/link";
import { ArtistByline } from "@/components/artist-link";
import { notFound } from "next/navigation";
import { cacheLife } from "next/cache";
import { WorkActions } from "@/components/work-actions";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";
import { formatYears } from "@/lib/format";
import { poemText } from "@/lib/text";

const PoemQuery = graphql(`
  query PoemPage($slug: String!) {
    poem(slug: $slug) {
      ...SalonPoem
      description
      moods {
        slug
        name
      }
    }
  }
`);

export async function getPoem(slug: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PoemQuery, { slug })).poem;
}

/** A whole poem, set as the poem of the day is, with what's known about it. */
export async function Poem({ slug }: { slug: string }) {
  const poem = await getPoem(slug);
  if (!poem) notFound();
  const text = poemText(poem.texts);
  const path = `/poems/${poem.slug}`;
  return (
    <article className="mx-auto flex max-w-[760px] flex-col items-center gap-8 text-center">
      <nav aria-label="Breadcrumb" className="self-start text-sm text-muted">
        <Link href="/library" className="text-accent">
          Library
        </Link>
        {" / "}
        <span aria-current="page">{poem.title}</span>
      </nav>
      <header>
        <p className="text-[13px] font-medium tracking-[0.12em] text-subtle uppercase">Poem</p>
        <h1 className="mt-3 font-display text-[clamp(40px,5vw,60px)] leading-[1.05] font-medium">
          {poem.title}
        </h1>
        <p className="mt-3 text-sm tracking-[0.1em] text-subtle uppercase">
          <ArtistByline artist={poem.artists[0]} rest={[formatYears(poem.year)]} />
        </p>
      </header>
      {text ? (
        <div className="text-left font-display text-[clamp(21px,2.2vw,26px)] leading-[1.6] whitespace-pre-line">
          {text.trim()}
        </div>
      ) : (
        <p className="text-muted">This poem&rsquo;s text is only in its books.</p>
      )}
      <WorkActions
        title={poem.title}
        path={path}
        noun="poem"
        work={{ kind: "POEM", id: poem.id }}
      />
      {poem.description && (
        <section className="flex w-full flex-col gap-3 border-t border-line pt-8 text-left">
          <h2 className="text-xs tracking-[0.1em] text-subtle uppercase">About the poem</h2>
          {poem.description.split(/\n\s*\n/).map((p, i) => (
            <p key={i} className="text-base leading-[1.7] text-ink-soft">
              {p}
            </p>
          ))}
          {poem.moods.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Moods">
              {poem.moods.map((m) => (
                <li key={m.slug}>
                  <Link href={`/library?mood=${m.slug}`} className="inline-flex rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium">
                    {m.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </article>
  );
}
