/** What the gallery shows: a mood, a style, and the page it opens at. */
export interface Choice {
  mood?: string;
  style?: string;
  page: number;
}

/** The gallery's address with some of the choice changed; a new filter starts at page 1. */
export function href(choice: Choice, change: Partial<Choice>) {
  const next = { ...choice, ...change };
  if ("mood" in change || "style" in change) next.page = 1;
  const params = new URLSearchParams();
  if (next.mood) params.set("mood", next.mood);
  if (next.style) params.set("style", next.style);
  if (next.page > 1) params.set("page", String(next.page));
  return params.size ? `/paintings?${params}` : "/paintings";
}
