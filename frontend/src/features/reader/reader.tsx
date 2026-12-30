import { notFound } from "next/navigation";
import { formatYears } from "@/lib/format";
import { getBook, getChapter, getOutline } from "./reader.data";
import { getSyncedPlace } from "./reading.data";
import { BookMark } from "./book-mark";
import { ReaderShell } from "./reader-shell";

/** A book's chapter in the reader; `chapter` undefined opens the first, or where the reader left off. */
export async function Reader({ slug, chapter }: { slug: string; chapter: number | undefined }) {
  const book = await getBook(slug);
  if (!book?.epub) notFound();
  const outline = await getOutline(slug);
  const index = chapter ?? 0;
  if (!outline.chapters.length || index >= outline.chapters.length) notFound();
  const html = await getChapter(slug, index);
  return (
    <ReaderShell
      book={{
        slug,
        title: book.title,
        author: book.author,
        years: formatYears(book.year),
        cover: book.cover?.urls.desktopThumb,
      }}
      bookId={book.id}
      outline={outline}
      chapter={index}
      explicit={chapter !== undefined}
      synced={getSyncedPlace(book.id)}
    >
      {index === 0 && <BookMark />}
      <div className="reader-text" dangerouslySetInnerHTML={{ __html: html }} />
    </ReaderShell>
  );
}

export async function bookTitle(slug: string) {
  const book = await getBook(slug);
  return book && [book.title, book.author].filter(Boolean).join(" · ");
}
