/** The feed's tabs, and which cards each one shows. */
export const KINDS = [
  { slug: undefined, label: "All" },
  { slug: "paintings", label: "Paintings" },
  { slug: "music", label: "Music" },
  { slug: "poetry", label: "Poetry" },
  { slug: "prose", label: "Prose" },
] as const;

export type Kind = (typeof KINDS)[number]["slug"];

type Card = "painting" | "music" | "poem" | "dialogue" | "novel" | "set";

const SHOWS: Record<NonNullable<Kind>, Card[]> = {
  paintings: ["painting", "dialogue"],
  music: ["music"],
  poetry: ["poem"],
  prose: ["novel"],
};

export function parseKind(value: string | string[] | undefined): Kind {
  return KINDS.find((k) => k.slug === value)?.slug;
}

export function shows(kind: Kind, card: Card): boolean {
  return kind === undefined || SHOWS[kind].includes(card);
}
