/** Where a reader is in a book: a chapter, and how far down it (0–1). */
export interface Place {
  chapter: number;
  at: number;
}

export interface Bookmark extends Place {
  /** The chapter's title, for the list. */
  title: string;
  /** When it was made, ms since 1970. */
  made: number;
}

export const placeKey = (book: string) => `pagesiq-place:${book}`;
export const bookmarksKey = (book: string) => `pagesiq-bookmarks:${book}`;

const isPlace = (v: unknown): v is Place =>
  typeof v === "object" &&
  v !== null &&
  Number.isInteger((v as Place).chapter) &&
  (v as Place).chapter >= 0 &&
  typeof (v as Place).at === "number";

function json(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function parsePlace(raw: string | null): Place | null {
  const v = json(raw);
  return isPlace(v) ? { chapter: v.chapter, at: Math.min(1, Math.max(0, v.at)) } : null;
}

export function parseBookmarks(raw: string | null): Bookmark[] {
  const v = json(raw);
  return Array.isArray(v)
    ? v.filter((b): b is Bookmark => isPlace(b) && typeof (b as Bookmark).title === "string")
    : [];
}

/** The bookmark at a place, if one is near it (within 2% of the chapter). */
export function bookmarkAt(marks: Bookmark[], place: Place): Bookmark | undefined {
  return marks.find((b) => b.chapter === place.chapter && Math.abs(b.at - place.at) < 0.02);
}

/** Adds a bookmark at the place, or takes away the one there; kept in reading order. */
export function toggleBookmark(marks: Bookmark[], place: Place, title: string, now: number) {
  const there = bookmarkAt(marks, place);
  const next = there
    ? marks.filter((b) => b !== there)
    : [...marks, { ...place, title, made: now }];
  return next.sort((a, b) => a.chapter - b.chapter || a.at - b.at);
}
