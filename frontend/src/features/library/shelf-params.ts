import { parseCentury, parseSlug } from "@/lib/filters";
import { parseLength } from "@/lib/reading-length";
import type { ShelfFilter } from "./links";

/** A shelf's filter and page from its address. */
export function shelfParams(params: Record<string, string | string[] | undefined>): {
  filter: ShelfFilter;
  page: number;
} {
  const page = typeof params.page === "string" && /^\d{1,5}$/.test(params.page) ? Number(params.page) : 1;
  return {
    filter: {
      mood: parseSlug(params.mood),
      country: parseSlug(params.country),
      century: parseCentury(params.century),
      length: parseLength(params.length),
    },
    page: Math.max(1, page),
  };
}
