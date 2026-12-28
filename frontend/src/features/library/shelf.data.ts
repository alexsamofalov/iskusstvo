import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import type { WorkKind } from "@/gql/graphql";
import { gql } from "@/lib/api";
import type { ShelfFilter } from "./links";

/** Works a shelf shows at a time. */
export const SHELF_PAGE = 24;

const ShelfQuery = graphql(`
  query Shelf(
    $kind: WorkKind!
    $mood: String
    $country: String
    $century: Int
    $first: Int!
    $offset: Int!
  ) {
    shelf(
      kind: $kind
      mood: $mood
      country: $country
      century: $century
      first: $first
      offset: $offset
    ) {
      total
      moods {
        works
        term {
          slug
          name
        }
      }
      countries {
        works
        term {
          slug
          name
        }
      }
      centuries {
        century
        works
      }
      novels {
        ...ShelfNovel
      }
      poems {
        ...SalonPoem
      }
    }
  }

  fragment ShelfNovel on Novel {
    slug
    title
    year {
      from
      to
      circa
    }
    artists {
      name
    }
    image {
      dominantColor
      ratio
      urls {
        desktopThumb
      }
    }
    books(language: "en") {
      book {
        slug
        file {
          format
          status
        }
      }
    }
  }
`);

/** A page of novels or poems, by mood, country and century, alphabetically. */
export async function getShelf(kind: "NOVEL" | "POEM", filter: ShelfFilter, page: number) {
  "use cache";
  cacheLife("hours");
  return (
    await gql(ShelfQuery, {
      kind: kind as WorkKind,
      mood: filter.mood ?? null,
      country: filter.country ?? null,
      century: filter.century ?? null,
      first: SHELF_PAGE,
      offset: (page - 1) * SHELF_PAGE,
    })
  ).shelf;
}

export type ShelfView = Awaited<ReturnType<typeof getShelf>>;
