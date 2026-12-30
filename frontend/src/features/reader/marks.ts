/** Where a reader is in a book: a chapter, and how far down it (0–1). */
export interface Place {
  chapter: number;
  at: number;
}

/** A place as this browser keeps it: with when it was read there (ms since 1970). */
export interface StoredPlace extends Place {
  t?: number;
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

export function parsePlace(raw: string | null): StoredPlace | null {
  const v = json(raw);
  if (!isPlace(v)) return null;
  const t = (v as StoredPlace).t;
  return {
    chapter: v.chapter,
    at: Math.min(1, Math.max(0, v.at)),
    ...(typeof t === "number" && Number.isFinite(t) ? { t } : {}),
  };
}

/**
 * The account's place, when it was read later than this browser's (on another device): the one
 * to open at. Null keeps this browser's. A place kept before times were (no `t`) loses.
 */
export function newerPlace(
  local: StoredPlace | null,
  account: (Place & { t: number }) | null,
): (Place & { t: number }) | null {
  if (!account) return null;
  if (!local?.t) return account;
  return account.t > local.t ? account : null;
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
