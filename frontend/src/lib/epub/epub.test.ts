import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  readChapter,
  readImage,
  readOutline,
  resolvePath,
  svgImagesAsPictures,
  withoutBoilerplate,
} from "./epub";

const CONTAINER = `<?xml version="1.0"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

const page = (body: string) =>
  `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{color:red}</style></head><body>${body}</body></html>`;

/** An EPUB 2 book (NCX) of three files, the first left out of the reading order's TOC. */
function epub2() {
  const zip = new JSZip();
  zip.file("META-INF/container.xml", CONTAINER);
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0">
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/two%20b.xhtml" media-type="application/xhtml+xml"/>
    <item id="img" href="images/plate.png" media-type="image/png"/>
  </manifest>
  <spine toc="ncx"><itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>`,
  );
  zip.file(
    "OEBPS/toc.ncx",
    `<?xml version="1.0"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>
  <navPoint id="a"><navLabel><text>Chapter  I</text></navLabel><content src="text/one.xhtml"/>
    <navPoint id="b"><navLabel><text>A scene</text></navLabel><content src="text/one.xhtml#scene"/></navPoint>
  </navPoint>
  <navPoint id="c"><navLabel><text>Chapter II</text></navLabel><content src="text/two%20b.xhtml"/></navPoint>
</navMap></ncx>`,
  );
  zip.file("OEBPS/text/cover.xhtml", page("<p>Cover</p>"));
  zip.file(
    "OEBPS/text/one.xhtml",
    page(
      `<h2 class="big" style="x">Chapter I</h2><p onclick="evil()">It is a truth ${"word ".repeat(500)}</p>` +
        `<script>alert(1)</script><img src="../images/plate.png" alt="A plate"/>` +
        `<p id="scene"><a href="two%20b.xhtml#end">on</a> <a href="https://example.com">web</a> <a href="#scene">here</a> <a href="missing.xhtml">gone</a> <a href="javascript:alert(1)">bad</a></p>`,
    ),
  );
  zip.file(
    "OEBPS/text/two b.xhtml",
    page(`<div><br/><br/></div><p><span>&#160;</span></p><div><img src="../images/plate.png"/></div><p id="end">The end.</p>`),
  );
  zip.file("OEBPS/images/plate.png", new Uint8Array([137, 80, 78, 71]));
  return zip;
}

/** An EPUB 3 book whose contents come from its nav document. */
function epub3() {
  const zip = new JSZip();
  zip.file("META-INF/container.xml", CONTAINER);
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="one.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="nav" linear="no"/><itemref idref="c1"/></spine>
</package>`,
  );
  zip.file(
    "OEBPS/nav.xhtml",
    page(
      `<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="one.xhtml">Only chapter</a></li></ol></nav>`,
    ),
  );
  zip.file("OEBPS/one.xhtml", page("<p>Hello.</p>"));
  return zip;
}

/** A Project Gutenberg book: its header opens the first file, its licence closes the last. */
function gutenberg() {
  const zip = new JSZip();
  zip.file("META-INF/container.xml", CONTAINER);
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <manifest>
    <item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="h0" href="h-0.xhtml" media-type="application/xhtml+xml"/>
    <item id="h1" href="h-1.xhtml" media-type="application/xhtml+xml"/>
    <item id="h2" href="h-2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="h0"/><itemref idref="h1"/><itemref idref="h2"/></spine>
</package>`,
  );
  zip.file(
    "OEBPS/toc.xhtml",
    page(
      `<nav epub:type="toc"><ol><li><a href="h-0.xhtml#pg-header-heading">The Project Gutenberg eBook of 813</a></li>` +
        `<li><a href="h-1.xhtml#ch1">Chapter I</a></li><li><a href="h-2.xhtml#pg-footer-heading">THE FULL PROJECT GUTENBERG LICENSE</a></li></ol></nav>`,
    ),
  );
  zip.file(
    "OEBPS/h-0.xhtml",
    page(
      `<header class="pg-boilerplate" id="pg-header"><h2 id="pg-header-heading">The Project Gutenberg eBook of 813</h2>` +
        `<div>This eBook is for the use of anyone anywhere</div><div id="pg-start-separator">*** START OF THE PROJECT GUTENBERG EBOOK 813 ***</div></header>` +
        `<h1>813</h1><p>By Maurice Leblanc</p>`,
    ),
  );
  zip.file(
    "OEBPS/h-1.xhtml",
    page(
      `<h2 id="ch1">Chapter I</h2><p>The end of it.</p>` +
        `<footer class="pg-boilerplate" id="pg-footer"><div>*** END OF THE PROJECT GUTENBERG EBOOK 813 ***</div><h2 id="pg-footer-heading">THE FULL LICENSE</h2></footer>`,
    ),
  );
  zip.file("OEBPS/h-2.xhtml", page(`<section id="pg-footer"><p>Section 1. General Terms of Use</p></section>`));
  return zip;
}

const links = {
  asset: (path: string) => `/asset/${path}`,
  chapter: (i: number, f?: string) => `?c=${i}${f ? `#${f}` : ""}`,
};

describe("epub", () => {
  it("resolves paths inside the book", () => {
    expect(resolvePath("OEBPS/text/one.xhtml", "../images/a.png")).toBe("OEBPS/images/a.png");
    expect(resolvePath("OEBPS/content.opf", "text/two%20b.xhtml")).toBe("OEBPS/text/two b.xhtml");
  });

  it("reads the reading order and an NCX table of contents", async () => {
    const { chapters, toc } = await readOutline(epub2());
    expect(chapters.map((c) => [c.path, c.title])).toEqual([
      ["OEBPS/text/cover.xhtml", "Part 1"],
      ["OEBPS/text/one.xhtml", "Chapter I"],
      ["OEBPS/text/two b.xhtml", "Chapter II"],
    ]);
    expect(chapters[1]!.minutes).toBe(2);
    expect(toc).toEqual([
      { label: "Chapter I", chapter: 1, fragment: undefined, depth: 0 },
      { label: "A scene", chapter: 1, fragment: "scene", depth: 1 },
      { label: "Chapter II", chapter: 2, fragment: undefined, depth: 0 },
    ]);
  });

  it("reads an EPUB 3 nav, leaving non-linear files out", async () => {
    const { chapters, toc } = await readOutline(epub3());
    expect(chapters.map((c) => c.title)).toEqual(["Only chapter"]);
    expect(toc).toEqual([{ label: "Only chapter", chapter: 0, fragment: undefined, depth: 0 }]);
  });

  it("gives a chapter as safe HTML with its links and pictures rewritten", async () => {
    const zip = epub2();
    const { chapters } = await readOutline(zip);
    const html = await readChapter(zip, chapters, 1, links);
    expect(html).toContain("<h2>Chapter I</h2>");
    expect(html).toContain('<img src="/asset/OEBPS/images/plate.png" alt="A plate" />');
    expect(html).toContain('<a href="?c=2#end">on</a>');
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">web</a>');
    expect(html).toContain('<a href="#scene">here</a>');
    expect(html).toContain("<span>gone</span>");
    expect(html).not.toMatch(/script|onclick|style|class=|javascript/);
    await expect(readChapter(zip, chapters, 9, links)).rejects.toThrow("No chapter 9");
  });

  it("drops spacers but keeps a block that holds a picture", async () => {
    const zip = epub2();
    const { chapters } = await readOutline(zip);
    expect(await readChapter(zip, chapters, 2, links)).toBe(
      '<div><img src="/asset/OEBPS/images/plate.png" alt="" /></div><p id="end">The end.</p>',
    );
  });

  it("leaves out Project Gutenberg's header, licence and the files that only held them", async () => {
    const zip = gutenberg();
    const { chapters, toc } = await readOutline(zip);
    expect(chapters.map((c) => c.path)).toEqual(["OEBPS/h-0.xhtml", "OEBPS/h-1.xhtml"]);
    expect(toc).toEqual([{ label: "Chapter I", chapter: 1, fragment: "ch1", depth: 0 }]);
    expect(await readChapter(zip, chapters, 0, links)).toBe("<h1>813</h1><p>By Maurice Leblanc</p>");
    expect(await readChapter(zip, chapters, 1, links)).toBe('<h2 id="ch1">Chapter I</h2><p>The end of it.</p>');
    expect(withoutBoilerplate("<p>No header here.</p>")).toBe("<p>No header here.</p>");
    expect(withoutBoilerplate('<header id="pg-header">PG</header><pre/><p>Text</p>')).toBe(
      "<pre></pre><p>Text</p>",
    );
    expect(
      withoutBoilerplate(
        "<p>The Project Gutenberg eBook, The New Life, by Dante</p><p>Project Gutenberg offers both stories.</p>" +
          "<div><p>He is done for.</p><p>End of Project Gutenberg's The Home and the World</p></div>",
      ),
    ).toBe("<p>Project Gutenberg offers both stories.</p><div><p>He is done for.</p></div>");
  });

  it("makes a cover drawn as an SVG image a plain picture", () => {
    expect(
      svgImagesAsPictures(
        `<div><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 2400"><image width="1600" xlink:href="cover.png"/></svg></div>`,
      ),
    ).toBe('<div><img src="cover.png" alt="" /></div>');
    expect(svgImagesAsPictures("<svg><path d='M0 0'/></svg>")).toBe("<svg><path d='M0 0'/></svg>");
  });

  it("serves only pictures from the book", async () => {
    const zip = epub2();
    expect(await readImage(zip, "OEBPS/images/plate.png")).toMatchObject({ type: "image/png" });
    expect(await readImage(zip, "OEBPS/text/one.xhtml")).toBeUndefined();
    expect(await readImage(zip, "OEBPS/images/none.png")).toBeUndefined();
  });
});
