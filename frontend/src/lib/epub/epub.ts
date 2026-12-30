import { DomUtils, parseDocument } from "htmlparser2";
import type { Element } from "domhandler";
import JSZip from "jszip";
import sanitizeHtml from "sanitize-html";

/** One file of the reading order: what the reader calls a chapter. */
export interface Chapter {
  /** Its path inside the epub. */
  path: string;
  /** From the table of contents, else "Part N". */
  title: string;
  /** Minutes to read, at 230 words a minute. */
  minutes: number;
}

/** A line of the table of contents. */
export interface TocEntry {
  label: string;
  /** Index into the chapters. */
  chapter: number;
  /** An anchor inside it. */
  fragment?: string;
  depth: number;
}

export interface Outline {
  chapters: Chapter[];
  toc: TocEntry[];
}

const WORDS_PER_MINUTE = 230;

const xml = (text: string) => parseDocument(text, { xmlMode: true });

const byLocalName = (name: string) => (el: Element) =>
  (el.name.split(":").pop() ?? el.name).toLowerCase() === name;

function findAll(root: Parameters<typeof DomUtils.findAll>[1], name: string) {
  return DomUtils.findAll(byLocalName(name), root);
}

/** "OEBPS/text/" + "../images/a.png" → "OEBPS/images/a.png". */
export function resolvePath(base: string, href: string): string {
  const parts = base.split("/").slice(0, -1);
  for (const part of decodeURIComponent(href).split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

async function text(zip: JSZip, path: string): Promise<string> {
  const file = zip.file(path);
  if (!file) throw new Error(`The epub has no ${path}`);
  return file.async("string");
}

/** The package file's path, from META-INF/container.xml. */
async function packagePath(zip: JSZip): Promise<string> {
  const container = xml(await text(zip, "META-INF/container.xml"));
  const rootfile = findAll(container.children, "rootfile")[0];
  const path = rootfile?.attribs["full-path"];
  if (!path) throw new Error("The epub names no package file");
  return path;
}

/** Project Gutenberg's header (licence, credits, "*** START ***") and footer (the full licence). */
const BOILERPLATE = /^pg-(header|footer)$/;
/** Older books' boilerplate lines in the text itself: "The Project Gutenberg EBook of …", "End of …". */
const BOILERPLATE_LINE =
  /^(\*+\s*)?((start|end) of (the |this )?project gutenberg|the project gutenberg e-?book\b|end of (the )?project gutenberg)/i;
const LINE_TAGS = new Set(["p", "div", "pre", "span", "h1", "h2", "h3", "h4", "h5", "h6"]);

/** A chapter's body without the publisher's boilerplate, which isn't the book. */
export function withoutBoilerplate(body: string): string {
  if (!/pg-(header|footer)|gutenberg/i.test(body)) return body;
  // XHTML: a self-closed <pre/> is empty, not the start of a block holding the rest.
  const doc = parseDocument(body, { recognizeSelfClosing: true });
  const line = (el: Element) => {
    if (!LINE_TAGS.has(el.name)) return false;
    const text = DomUtils.textContent(el).replace(/\s+/g, " ").trim();
    return text.length < 400 && BOILERPLATE_LINE.test(text);
  };
  const found = DomUtils.findAll((el) => BOILERPLATE.test(el.attribs.id ?? "") || line(el), doc.children);
  for (const el of found) DomUtils.removeElement(el);
  return DomUtils.getOuterHTML(doc);
}

/** A cover drawn as an SVG `<image>` (as Project Gutenberg's are), made a plain picture. */
export function svgImagesAsPictures(body: string): string {
  return body.replace(
    /<svg\b[^>]*>[\s\S]*?<image\b[^>]*?\s(?:xlink:)?href="([^"]+)"[\s\S]*?<\/svg>/gi,
    '<img src="$1" alt="" />',
  );
}

const bodyOf = (source: string) => /<body[^>]*>([\s\S]*)<\/body>/i.exec(source)?.[1] ?? source;

function wordCount(html: string): number {
  const body = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  return body.split(/\s+/).filter(Boolean).length;
}

/** The reading order and the table of contents (EPUB 3 nav, else the EPUB 2 NCX). */
export async function readOutline(zip: JSZip): Promise<Outline> {
  const opfPath = await packagePath(zip);
  const opf = xml(await text(zip, opfPath));
  const manifest = new Map<string, { path: string; type: string; properties: string }>();
  for (const item of findAll(opf.children, "item")) {
    const { id, href } = item.attribs;
    if (id && href)
      manifest.set(id, {
        path: resolvePath(opfPath, href),
        type: item.attribs["media-type"] ?? "",
        properties: item.attribs.properties ?? "",
      });
  }
  const allSpine = findAll(opf.children, "itemref")
    .filter((ref) => ref.attribs.linear !== "no")
    .map((ref) => manifest.get(ref.attribs.idref ?? ""))
    .filter((item): item is NonNullable<typeof item> => item !== undefined)
    .map((item) => item.path);
  // A file left empty once the boilerplate is gone (one holding only the licence) is no chapter.
  const bodies = new Map(
    await Promise.all(
      [...new Set(allSpine)].map(
        async (path) => [path, withoutBoilerplate(bodyOf(await text(zip, path)))] as const,
      ),
    ),
  );
  const spine = allSpine.filter((path) => {
    const body = bodies.get(path) ?? "";
    return wordCount(body) > 0 || /<(img|image|svg)\b/i.test(body);
  });
  const index = new Map(spine.map((path, i) => [path, i]));

  const toc: TocEntry[] = [];
  const add = (label: string, href: string, base: string, depth: number) => {
    const [file, fragment] = href.split("#");
    const chapter = index.get(resolvePath(base, file ?? ""));
    const clean = label.replace(/\s+/g, " ").trim();
    if (chapter !== undefined && clean && !fragment?.startsWith("pg-"))
      toc.push({ label: clean, chapter, fragment, depth });
  };
  const nav = [...manifest.values()].find((m) => m.properties.split(/\s+/).includes("nav"));
  const ncxId = findAll(opf.children, "spine")[0]?.attribs.toc;
  const ncx = ncxId
    ? manifest.get(ncxId)
    : [...manifest.values()].find((m) => m.type === "application/x-dtbncx+xml");
  if (nav) {
    const doc = xml(await text(zip, nav.path));
    const tocNav =
      findAll(doc.children, "nav").find((n) => n.attribs["epub:type"]?.includes("toc")) ??
      findAll(doc.children, "nav")[0];
    const walk = (list: Element, depth: number) => {
      for (const li of list.children.filter(
        (c): c is Element => c.type === "tag" && byLocalName("li")(c),
      )) {
        const a = li.children.find((c): c is Element => c.type === "tag" && byLocalName("a")(c));
        if (a?.attribs.href) add(DomUtils.textContent(a), a.attribs.href, nav.path, depth);
        const sub = li.children.find((c): c is Element => c.type === "tag" && byLocalName("ol")(c));
        if (sub) walk(sub, depth + 1);
      }
    };
    const ol = tocNav && findAll(tocNav.children, "ol")[0];
    if (ol) walk(ol, 0);
  }
  if (!toc.length && ncx) {
    const doc = xml(await text(zip, ncx.path));
    const walk = (parent: Element["children"], depth: number) => {
      for (const point of parent.filter(
        (c): c is Element => c.type === "tag" && byLocalName("navpoint")(c),
      )) {
        const label = findAll(point.children, "text")[0];
        const src = findAll(point.children, "content")[0]?.attribs.src;
        if (label && src) add(DomUtils.textContent(label), src, ncx.path, depth);
        walk(point.children, depth + 1);
      }
    };
    const map = findAll(doc.children, "navmap")[0];
    if (map) walk(map.children, 0);
  }

  const chapters = spine.map((path, i) => ({
    path,
    title: toc.find((t) => t.chapter === i)?.label ?? `Part ${i + 1}`,
    minutes: Math.max(1, Math.round(wordCount(bodies.get(path) ?? "") / WORDS_PER_MINUTE)),
  }));
  return { chapters, toc };
}

const TAGS = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "em", "i", "strong", "b", "u", "s",
  "small", "sup", "sub", "span", "div", "section", "blockquote", "q", "cite", "abbr", "ul",
  "ol", "li", "dl", "dt", "dd", "a", "img", "figure", "figcaption", "table", "thead", "tbody",
  "tr", "th", "td", "pre", "code",
];

const SPACERS = new Set(["p", "div", "span", "section"]);

/**
 * A chapter's body as safe HTML, without the publisher's boilerplate: text, headings, emphasis, lists, tables and pictures, with no
 * scripts, styles or classes. Pictures point at `asset(path)`, links inside the book at
 * `chapterHref(index, fragment)`.
 */
export async function readChapter(
  zip: JSZip,
  chapters: Chapter[],
  index: number,
  links: { asset: (path: string) => string; chapter: (index: number, fragment?: string) => string },
): Promise<string> {
  const chapter = chapters[index];
  if (!chapter) throw new Error(`No chapter ${index}`);
  const source = await text(zip, chapter.path);
  const body = svgImagesAsPictures(withoutBoilerplate(bodyOf(source)));
  const byPath = new Map(chapters.map((c, i) => [c.path, i]));
  return sanitizeHtml(body, {
    allowedTags: TAGS,
    allowedAttributes: {
      "*": ["id", "lang"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "width", "height"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      ol: ["start"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      img: (tag, attribs) => ({
        tagName: tag,
        attribs: {
          ...attribs,
          src: attribs.src ? links.asset(resolvePath(chapter.path, attribs.src)) : "",
          alt: attribs.alt ?? "",
        },
      }),
      a: (tag, attribs): sanitizeHtml.Tag => {
        const href = attribs.href ?? "";
        if (/^(https?:|mailto:)/i.test(href))
          return { tagName: tag, attribs: { href, target: "_blank", rel: "noopener noreferrer" } };
        if (href.startsWith("#")) return { tagName: tag, attribs: { href } };
        const [file, fragment] = href.split("#");
        const target = byPath.get(resolvePath(chapter.path, file ?? ""));
        return target === undefined
          ? { tagName: "span", attribs: {} }
          : { tagName: tag, attribs: { href: links.chapter(target, fragment) } };
      },
    },
    exclusiveFilter: (frame) =>
      (frame.tag === "img" && !frame.attribs.src) ||
      // Spacers: blocks of line breaks and non-breaking spaces, with no picture in them.
      (SPACERS.has(frame.tag) && !frame.text.trim() && !frame.mediaChildren.length),
  }).trim();
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
};

/** A picture from the epub, with its type; undefined for anything that isn't one. */
export async function readImage(
  zip: JSZip,
  path: string,
): Promise<{ bytes: Uint8Array; type: string } | undefined> {
  const type = IMAGE_TYPES[path.split(".").pop()?.toLowerCase() ?? ""];
  const file = zip.file(path);
  if (!type || !file) return undefined;
  return { bytes: await file.async("uint8array"), type };
}
