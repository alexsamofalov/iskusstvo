interface WithBooks {
  books: { book: { slug: string; file?: { format?: string | null; status: string } | null } }[];
}

/** The first of a work's books that has an epub ready to read. */
export function readableBook(work: WithBooks): string | undefined {
  return work.books.find((b) => b.book.file?.format === "EPUB" && b.book.file.status === "READY")
    ?.book.slug;
}
