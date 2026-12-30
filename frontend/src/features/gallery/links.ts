/** Which paintings the gallery shows. */
export interface Filter {
  mood?: string;
  style?: string;
  country?: string;
  century?: number;
}

/** What the gallery shows, and the page it opens at. */
export interface Choice extends Filter {
  page: number;
}

/** The gallery's address with some of the choice changed; a new filter starts at page 1. */
export function href(choice: Choice, change: Partial<Choice>) {
  const next = { ...choice, ...change };
  if (["mood", "style", "country", "century"].some((k) => k in change)) next.page = 1;
  const params = new URLSearchParams();
  if (next.mood) params.set("mood", next.mood);
  if (next.style) params.set("style", next.style);
  if (next.country) params.set("country", next.country);
  if (next.century !== undefined) params.set("century", String(next.century));
  if (next.page > 1) params.set("page", String(next.page));
  return params.size ? `/paintings?${params}` : "/paintings";
}

/** The filter alone, for the API. */
export function filterOf({ mood, style, country, century }: Filter): Filter {
  return { mood, style, country, century };
}
