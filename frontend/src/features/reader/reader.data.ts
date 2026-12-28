import JSZip from "jszip";
import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";
import { readChapter, readImage, readOutline, type Outline } from "@/lib/epub/epub";

const BookQuery = graphql(`
  query ReaderBook($slug: String!) {
    book(slug: $slug) {
      id
      slug
      title
      year {
        from
        to
        circa
      }
      cover {
        dominantColor
        urls {
          desktopThumb
        }
      }
      file {
        url
        format
        status
      }
      contents {
        novel {
          title
          year {
            from
            to
            circa
          }
          artists {
            name
          }
        }
      }
    }
  }
`);

/** A book's title, author and epub, or null when there's no such book. */
export async function getBook(slug: string) {
  "use cache";
  cacheLife("hours");
  const { book } = await gql(BookQuery, { slug });
  if (!book) return null;
  const novel = book.contents.find((c) => c.novel)?.novel;
  const epub =
    book.file?.format === "EPUB" && book.file.status === "READY" ? book.file.url : undefined;
  return {
    id: book.id,
    slug: book.slug,
    title: novel?.title ?? book.title,
    author: novel?.artists.map((a) => a.name).join(", ") || undefined,
    year: novel?.year ?? book.year,
    cover: book.cover,
    epub,
  };
}

/** The storage's public address, swapped for the container network's when there is one. */
function internal(url: string): string {
  const from = process.env.S3_PUBLIC_URL;
  const to = process.env.S3_INTERNAL_URL;
  return from && to && url.startsWith(from) ? to + url.slice(from.length) : url;
}

// The last few books opened, unzipped: a reader turns many pages of one book.
const opened = new Map<string, Promise<JSZip>>();
const KEEP = 4;

async function openEpub(slug: string): Promise<JSZip> {
  const cached = opened.get(slug);
  if (cached) {
    opened.delete(slug);
    opened.set(slug, cached);
    return cached;
  }
  const loading = (async () => {
    const book = await getBook(slug);
    if (!book?.epub) throw new Error(`Book ${slug} has no epub to read`);
    const res = await fetch(internal(book.epub));
    if (!res.ok) throw new Error(`Book ${slug}: the epub answered ${res.status}`);
    return JSZip.loadAsync(await res.arrayBuffer());
  })();
  opened.set(slug, loading);
  loading.catch(() => opened.delete(slug));
  while (opened.size > KEEP) opened.delete(opened.keys().next().value!);
  return loading;
}

export async function getOutline(slug: string): Promise<Outline> {
  "use cache";
  cacheLife("days");
  return readOutline(await openEpub(slug));
}

/** A chapter as safe HTML, its pictures and links pointing back into the reader. */
export async function getChapter(slug: string, index: number): Promise<string> {
  "use cache";
  cacheLife("days");
  const zip = await openEpub(slug);
  const { chapters } = await getOutline(slug);
  return readChapter(zip, chapters, index, {
    asset: (path) => `/read/${slug}/asset/${path.split("/").map(encodeURIComponent).join("/")}`,
    chapter: (i, fragment) => `/read/${slug}?c=${i}${fragment ? `#${fragment}` : ""}`,
  });
}

export async function getImage(slug: string, path: string) {
  return readImage(await openEpub(slug), path);
}
