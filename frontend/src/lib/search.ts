/** The most a search may type (the API's limit). */
export const MAX_SEARCH = 80;

/** Words searched for, from the address: trimmed, at most `MAX_SEARCH` characters, or nothing. */
export function parseQuery(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const words = value.trim().replace(/\s+/g, " ");
  return words && words.length <= MAX_SEARCH ? words : undefined;
}
