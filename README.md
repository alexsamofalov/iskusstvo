# iskusstvo

Store and browse paintings, songs, films and poems.

**Stack:** NestJS (backend) · Next.js (frontend) · PostgreSQL · Redis + BullMQ · S3-compatible storage (RustFS) · Traefik · Docker → Kubernetes

## Layout

```
backend/            NestJS app (standalone package)
frontend/           Next.js app (standalone package)
docker/
  backend/          Dockerfile + Dockerfile.dockerignore
  frontend/         Dockerfile + Dockerfile.dockerignore
  traefik/          reverse proxy config + local certs (gitignored)
  scripts/          scaffold.sh (creates backend/ + frontend/)
backend/schema/     generated GraphQL schema (committed, used by frontend codegen)
backend/drizzle/    SQL migrations
compose.yaml        local dev environment
Makefile            shortcuts (`make help`)
```

### Backend source (`backend/src/`)

```
db/schema/          Drizzle tables, one file per area (columns.ts: shared column helpers)
uploads/            what every imported file shares: safe download, URL rules, raw/ files,
                    per-host rate limit, and media-import.ts (the generic import pipeline)
images/             image import: variants, reprocessing, maintenance
audio/  documents/  mp3 and book file import: a probe + a definition for media-import.ts,
                    and their GraphQL type
catalog/            the read-only catalog, one folder per feature:
  shared/           types, kind-keyed link tables, query helpers, GraphQL helpers, loaders base
  lookups/  media/  styles, moods, museums, keywords, languages… / imported files by id
  sources/          where artists and paintings came from (provenance)
  artists/  paintings/  music/  literature/  books/
scraping/           painters, paintings, composers and recordings from open sources: the
                    ranking (painters/, composers/), one file per painting source (sources/),
                    the recording sources (recordings/), merging into the catalog (ingest/),
                    pictures of works and artists from Wikimedia (pictures/)
attachments/        attaching an image by hand to an artist, a track, an album, a book, a
                    novel or a poem
enrichment/         AI enrichment: claims, saves that only add, the MCP tools and prompts
accounts/           users, sign-in (email and password, Google), sessions and their store,
                    the confirmation and reset mails, the profile, password and avatar
catalog/works/      a reference to any work (kind + id), the WorkItem union and its loading
reactions/          likes (public counts) and favorites (private), on works and collections
collections/        members' galleries (mixed works) and playlists (music), public or private
reading/            a member's place in each book, and the books they finished
for-you/            the endless feed under the salon: works related to what a member liked
mail/               the mail transport (MAIL_TRANSPORT) and the layout every mail shares
mcp/                the MCP server (only with MCP_ENABLED=true)
cli.ts              `cli images:import | images:attach | audio:import | documents:import |
                    books:reading-time | scrape:* | enrich:*`
```

A catalog feature folder holds its repository, its DataLoaders, its GraphQL models, mappers and
resolvers, and its Nest module. Imports go one way: `shared` ← `lookups`, `media` ← `artists` ←
`paintings`, `music`, `literature` ← `books`. A field against that direction (`Artist.paintings`,
`Novel.books`) is resolved by the feature that knows both types.

- **A new kind of file** (say, video): a probe that reads the bytes, a `MediaImportDefinition`
  (table, queue, topic, env keys, storage key) passed to `createMediaImport()`, a GraphQL model
  and resolver, and a CLI entry. Copy `audio/`, not the pipeline.
- **A new kind of work** (say, films): its tables in `db/schema/`, a row in each kind-keyed map in
  `catalog/shared/links.ts`, and a feature folder built like `paintings/`.

### Frontend source (`frontend/src/`)

The pagesiq design (`template/pagesiq.html`, not committed) on the catalog: Discover (today's
salon), the gallery of paintings, a painting, an artist (their works as a timeline), Listen,
Books and Poetry, the book reader, a poem, and accounts: sign in, create an account, forgot password, the account page. Members like and
save works, make galleries and playlists, and their place in a book follows them; /you
("Yours" in the nav) lists it all. Under the salon, an endless feed picks works from what they
liked. A guest who presses Like or Save is asked to join. Share works. There are no comments
for now. The gallery, music, Books and Poetry choose works by mood, country (the lead
artist's) and century; long lists load as the reader scrolls.

```
app/                routes: (site)/ under the nav (/, /paintings, /paintings/[slug],
                    /artists/[slug], /music, /books, /poems, /poems/[slug], /account, /you,
                    /galleries/[id], /playlists/[id]); (auth)/ the sign-in
                    screens without it; read/[book] is the reader, outside it, with its own toolbar;
                    auth/oidc/ passes Google's redirects through the site
components/         shared UI: nav, icons, pictures, section header, accounts dialog, share,
                    like and save buttons (work-state.tsx)
features/           one folder per screen: salon/ (the feed), gallery/, artwork/, artist/, music/,
                    player/, reader/, library/ (Books and Poetry), poem/, accounts/, collections/ (galleries,
                    playlists, the save-to dialog, work tiles), you/ (your page), for-you/
                    (the endless feed under the salon)
lib/                api.ts (gql() runs a typed document), session.ts (calls the API as the
                    visitor), countries.ts, fragments.ts, epub/ (reads an epub:
                    outline, safe chapter HTML, pictures), fonts, theme, formatting
gql/                generated by GraphQL Codegen from backend/schema/schema.gql: committed,
                    since the web image is built without the backend folder
```

- **Data:** server components call `gql()` inside `'use cache'` functions; the server reaches the
  API by `API_INTERNAL_URL`. A browser that needs data calls a server function (`"use server"`),
  never the API across origins. After changing a query, run `pnpm codegen` in `frontend/`.
- **Curated queries:** the screens use `salon`, `pairsWith`, `gallery`, `listening`,
  `paintingFor` and `shelf` (backend `catalog/salon/`): only works ready to show (an image, audio with a real
  title, a poem's text, a novel's epub) and enriched.
- **Country and century** (`catalog/salon/browse.ts`): `gallery`, `listening` and `shelf` take
  `country` (a slug) and `century` (19 for 1801–1900, -5 for the 5th BCE), and return
  `countries` and `centuries` with counts, each within the other choice. A work's country is its
  lead artist's (credited at position 0; an artist can have several); its century comes from its
  year or, undated, from when that artist was 40. Both filters stay in forms Postgres can
  estimate (a join through the credit, a range on the indexed year): computed, it misjudged
  the rows and a page took seconds.
- **Reading length** (same file): `shelf`, `salon` and `forYou` take a `length` for novels
  (`TEN_MINUTES`, `HALF_AN_HOUR`, `AN_HOUR`, `THREE_HOURS` (each "up to"), or `LONGER`), and
  the shelf returns `lengths` with counts. A novel's length is its fullest ready epub's
  `reading_minutes`; a book under 8 minutes is taken for a stub (Wikisource often gives a
  contents page as the book) and gives none. The site's Books page and main page offer them
  as a Length / Read filter (`?length=1-hour`).
- **Filters on the site** (`components/filter-bar.tsx`, `filter-menu.tsx`): each page's search
  and filters sit in one bar, sticky from a tablet's width. A filter is a button that opens its
  choices with their counts (a sheet on a phone; long lists can be narrowed by typing); the
  choices in force show under the bar, each with a ×, and Clear all. The menus are `<details>`
  of links, so they work without JavaScript.
- **Search** (same file; `suggest` in `salon.resolver.ts`): `suggest(kind, q)` offers artists
  first (surname first, then the kind's rank), then works, 10 in all. A name matches when a word
  of it starts with the text, accents and case aside (the `unaccent` extension): "do" finds
  Dostoyevsky. Artists match in any language, and with no exact match, by a near spelling
  (`pg_trgm`, 4 letters on): "dostoevsky". Works match by their English name. `gallery` and
  `shelf` take `artist` (a slug) and `q`, `listening` takes `q` (its artist is `composer`), and
  each returns the `artist` chosen. The site's search box (`features/search/`) is on Gallery,
  Music, Books and Poetry: choosing an artist shows their works (`?artist=`), a painting or poem
  opens its page, a piece or novel (no page each) is searched by name, and Enter searches the
  words (`?q=`).
- **The reader** fetches a book's epub on the server by `S3_INTERNAL_URL` (compose swaps it for
  the public `S3_PUBLIC_URL` prefix). Its settings, reading place and bookmarks stay in
  localStorage; a member's place also goes to their account (5 s after they stop, on a new
  chapter, when the page is hidden), and whichever was read later opens the book. It leaves out Project Gutenberg's header, licence and boilerplate lines as it
  reads a chapter (`lib/epub/epub.ts`; the stored files are untouched), and opens every book
  with the pagesiq mark.
- **Who is signed in** is read behind `<Suspense>`, never in `'use cache'`:
  `getAccount()` (`features/accounts/account.data.ts`) asks the API's `me` with the visitor's
  cookie, and costs nothing for a guest. Forms post to server functions, which call the API
  through `callApi()` (`lib/session.ts`): the visitor's cookie, Origin and address go with the
  call, and the session cookie the API sets comes back onto the site's response.
- **Likes and saves:** `WorkStateProvider` (root layout) loads every Like and Save button's
  state on a page in one server-function call; a click shows at once and is put back if the API
  refuses. Signing in or out starts the states over.
- **One audio element** in the root layout plays everything, so music goes on between pages.
- The web container serves the code it was built with: after changing `frontend/`, run
  `docker compose up -d --build web` (or `docker compose watch`).

## Local URLs

| URL | Service |
|---|---|
| https://iskusstvo.test | frontend |
| https://api.iskusstvo.test | backend |
| https://traefik.iskusstvo.test | Traefik dashboard |
| https://mail.iskusstvo.test | Mailpit (catches outgoing mail) |
| https://s3.iskusstvo.test | S3 API |
| https://s3-console.iskusstvo.test | RustFS console |
| https://grafana.iskusstvo.test | Grafana: traces and metrics (`make obs` only) |
| https://pgadmin.iskusstvo.test | pgAdmin: log in as `admin@iskusstvo.test` with `POSTGRES_PASSWORD` from `.env`; the dev server is already registered |
| `localhost:5432` / `localhost:6379` | Postgres / Redis |

## First-time setup

```bash
brew install mkcert nss
mkcert -install            # trust the local CA (one-time)
cp .env.example .env
make certs                 # wildcard cert for *.iskusstvo.test
make hosts                 # prints the line to add to /etc/hosts
make scaffold              # only once, when backend/ and frontend/ don't exist yet
(cd backend && pnpm install) && (cd frontend && pnpm install)   # node_modules for the IDE
make dev                   # build + run with hot reload
```
## Image import pipeline

Paintings are imported from the URL of their original image. The import runs in a queue, so any caller can trigger it: GraphQL, the CLI, a cron job, or other modules.

```
importImage(url) ─┐                         ┌─ one Postgres transaction ─────────────┐
make import url=… ├─▶ ImagesService ───────▶│ image_uploads row (pending)            │
cron / CronJob   ─┘   .enqueueImport        │ + outbox message image.import-requested│
                                            └───────────────┬────────────────────────┘
                         outbox relay (retries until Redis answers) ─▶ BullMQ job (deduplicated)
                                                            │
  worker: per-host rate limit → download (SSRF-safe, SHA-256 while streaming)
          → same bytes already stored? → alias of that image, nothing re-encoded
          → sharp: decode once, 4 variants in parallel → S3 → row ready
```

| Column | Stored as |
|---|---|
| `raw_image` | the original bytes, untouched, private (`raw/…`); an original over `IMAGE_ORIGINAL_MAX_BYTES` (5 MB) is stored instead as a JPEG within that size (quality 90 → 70, then scaled down in 10% steps) |
| `image` | AVIF, fits inside 2560×2560 |
| `desktop_thumb` / `mobile_thumb` | AVIF, 2000 / 480 px wide (never upscaled) |
| `image_social` | JPEG 1200×630 (Open Graph); the whole painting on its dominant color |
| `dominant_color`, `placeholder` | `#rrggbb` and a [ThumbHash](https://evanw.github.io/thumbhash/) (~25 bytes): paint a blurred box before the image loads |

- **Versioned URLs:** public keys carry a hash of their bytes (`image.cb165667.avif`), so `Cache-Control: immutable` is safe. `reprocessImage(id)` re-encodes from the stored original (no new download), writes new keys and deletes the old ones. To redo many at once, after a variant changes: `make reprocess-images wider=800` (`cli images:reprocess --wider-than 800`) queues every ready image whose original is wider, for the worker to do in the background. Originals and bucket listings return 403.
- **No lost imports:** the row and the import request are committed together (`@nestjs/outbox`). If Redis is down, `importImage` still succeeds and the job is queued once Redis is back.
- **Duplicates:** the same URL is never downloaded twice (`UNIQUE original_url`), and the same bytes from another URL become an alias (`duplicateOf`) of the first image.
- **Politeness:** at most `IMAGE_HOST_RATE_PER_SEC` downloads per source host (shared across workers, in Redis). A `429`/`503` with `Retry-After` waits that long instead of the fixed backoff.
- **Retries:** network errors, 5xx and 429 are retried 3 times with exponential backoff. 404s, non-images and blocked addresses fail right away. `importImage(url, retryFailed: true)` re-queues a failed import.
- **Recovery:** a scheduled maintenance job re-queues imports stuck in `pending` or `processing`.
- **SSRF protection:** only public internet addresses can be downloaded. Loopback, private ranges, cloud metadata and Docker service names are refused.
- **Listing:** `images(first, after)` is a cursor connection (keyset pagination on `(date_add, id)`); `totalCount` is only counted when asked for.
- **Admin:** `importImage` and `reprocessImage` need the `x-admin-key` header (`ADMIN_API_KEY` in `.env`) until real auth exists, and are rate-limited (`IMPORT_RATE_LIMIT_PER_MIN`).

```bash
make import url="https://upload.wikimedia.org/…/painting.jpg"   # or file=urls.txt, retry=1
```

### Importing a file you put into S3

To import a file from your computer, put it into the bucket's private `raw/` area first (S3 console at `https://s3-console.iskusstvo.test`, `aws s3 cp`, or your own client), then import its S3 URL like any other:

```bash
aws --endpoint-url https://s3.iskusstvo.test s3 cp painting.jpg s3://media/raw/uploads/painting.jpg
make import url="https://s3.iskusstvo.test/media/raw/uploads/painting.jpg"
```

- For a URL in our own bucket (public or internal endpoint, query string ignored), the worker **reads the file from storage** instead of downloading it, and **that file becomes the image's original as it is**: no copy under `images/<id>/original.*`. The pipeline never deletes it; reprocessing reads it again. A file over 5 MB is left untouched too, and a compressed copy under `images/<id>/original.jpg` becomes the original.
- `original_url` is stored in one canonical form (`https://s3.<domain>/<bucket>/raw/<key>`), so the same file is one image.
- Only `raw/` is accepted: `public/` holds generated files. The same size limit as downloads applies (`IMAGE_IMPORT_MAX_BYTES`, 200 MB: museum masters are large, and are compressed afterwards).

## Audio import (mp3)

mp3 files come in the same way as images: an http(s) URL is downloaded by the worker, or a file put into the bucket's private `raw/` area is read from there. The row and its outbox message commit together, and a BullMQ job (`audio-import` queue) does the rest.

```bash
make import-audio url="https://example.org/song.mp3"    # or file=urls.txt, retry=1
aws --endpoint-url https://s3.iskusstvo.test s3 cp song.mp3 s3://media/raw/uploads/song.mp3
make import-audio url="https://s3.iskusstvo.test/media/raw/uploads/song.mp3"
```

- The worker checks the bytes really are an mp3 (MPEG Layer III, read with `music-metadata`; the file name and Content-Type don't count) and records its duration, bitrate, sample rate and channels in `audio_uploads`.
- The file is stored **as it is**, with no transcoding, at `audio/{id}/track.{hash}.mp3` on the public disk, cached `immutable` for a year: other bytes get another URL. A file from `raw/` stays where it is.
- Not an mp3, larger than `AUDIO_IMPORT_MAX_BYTES` (100 MB), missing, or a 4xx: the import fails at once. Other errors are retried (`AUDIO_IMPORT_ATTEMPTS`). Downloads share the per-host rate limit with images.
- A scraped recording records its license (public domain or CC0), credit and source page, like an image; a file imported by hand has none.
- GraphQL: `importAudio(url, retryFailed)` (admin key) and `audio(id) { status url durationMs license credit … }`.

## Attaching an image by hand

A composer's or painter's portrait, or the one picture of a track, an album, a book (its cover), a novel or a poem, can be added from any URL. The image is imported like any other (deduplicated, processed by the worker), then linked: an artist gains it after their other images; anything else gets it as its picture, replacing the one it had.

```bash
make attach-image target=artist slug=pyotr-ilyich-tchaikovsky url="https://…/photo.jpg"
make attach-image target=album slug=les-genies-du-classique-volume-iii-no-6-tchaikovsky \
  url="https://…/cover.jpg" license=pd credit="Library of Congress"
make attach-image target=novel slug=war-and-peace-leo-tolstoy url="https://…/title-page.jpg" license=pd
```

- `license` (pd or cc0) and `credit` are only for images from free sources; an image you may use yourself needs neither.
- GraphQL: `attachImage(target: ARTIST | TRACK | ALBUM | BOOK | NOVEL | POEM, slug, url, license, credit)` (admin key).

## Book file import (pdf, epub)

Book files come in like mp3s, through the `document-import` queue:

```bash
make import-book url="https://example.org/war-and-peace.pdf"    # or file=urls.txt, retry=1
aws --endpoint-url https://s3.iskusstvo.test s3 cp book.epub s3://media/raw/uploads/book.epub
make import-book url="https://s3.iskusstvo.test/media/raw/uploads/book.epub"
```

- The format comes from the bytes: a `%PDF-` header, or a zip whose first entry is the epub `mimetype` file. For a pdf, the worker reads the page count with `unpdf`; an epub reflows, so it has none. Both land in `document_uploads`.
- The file is stored as it is at `books/{id}/book.{hash}.pdf|epub` on the public disk, cached `immutable` for a year.
- Neither pdf nor epub, a pdf that can't be read, larger than `DOCUMENT_IMPORT_MAX_BYTES` (200 MB), missing, or a 4xx: the import fails at once. Other errors are retried (`DOCUMENT_IMPORT_ATTEMPTS`).
- A scraped book file records its license (public domain or CC0), credit and source page, as images and mp3s do; a file imported by hand has none.
- GraphQL: `importDocument(url, retryFailed)` (admin key) and `document(id) { status url format pageCount license credit … }`.
- **Reading time:** the worker also counts the words a reader reads (`document_uploads.word_count`, `documents/word-count.ts`). For an epub that is the chapters of its spine, minus non-linear ones, markup that isn't text, and Project Gutenberg's header and licence. For a pdf it is its text layer, so a scanned pdf has none. The book gets `books.reading_minutes` at 238 words a minute, an adult's silent reading of English non-fiction (Brysbaert 2019), and at least one minute. It is in GraphQL as `Book.readingMinutes`. Files imported before this, or after the counting rules change, are counted with `make reading-time` (`all=1` counts every file again): about a minute for 2,400 books.
- **Withdrawn books:** a book whose file isn't the book (a Wikisource contents page, a first chapter, a Gutenberg index of links) gets a `books.withdrawn_reason` rather than being deleted. It is then off the site everywhere: its page and the book list, its works' editions, the shelves, salon and feed, and members' places in it. The book stays in the database, the ingest skips it (it doesn't import a slug twice), and setting the reason back to null brings it back. Migration `0034_withdraw_incomplete_books` withdrew the 12 found on 2026-12-28; `0035` then deleted the 9 novels among them that have no complete public-domain English text (and the 3 index pages that were never novels), with their books and files, and `0036` the other 3 (stub editions of novels that keep a whole one). To withdraw another, add a migration with an `UPDATE books SET withdrawn_reason = '…' WHERE slug = '…'`, so every database gets it.

## Scraping painters and paintings

Painters and paintings come from open sources (Wikidata, museum open-access APIs). Each source implements one interface (`PaintingSource` in `src/scraping/painting-source.ts`: a painter's paintings, a page at a time) and only maps its records to `ScrapedPainting`; it never writes to the database.

```bash
make scrape-painters wait=1                        # step 1: rank the top 1000 painters, fetch their details
make scrape-painters dry-run=1                     # only make the list (backend/data/painters.json)
make scrape-painters from-file=1                   # queue the saved list again, without ranking
make scrape-paintings per-painter=30 wait=1        # step 2: every ranked painter, every source
make scrape-paintings top=100 per-painter=10       # the first 100 of the list
make scrape-paintings source=met painter=Q5582     # one source, one painter (Wikidata id)
```

**Step 1, the painter list** (`src/scraping/painters/`, about 3 minutes to rank, 6 to fetch):

- **Ranking:** Wikidata painters and printmakers with more than 10 Wikipedia articles, ranked by that count (`artists.popularity`). Only paintings count, not prints, so a printmaker without paintings drops off. A painter needs paintings with an image on Wikidata to count: 5 in Western Europe and North America, 3 in Eastern Europe, 1 elsewhere, where fewer paintings have items. This keeps out the famous for something else.
- **The whole world:** about 600 places go to the global ranking. Each other region has places of its own (`REGION_QUOTAS` in `regions.ts`: Eastern Europe 110, East Asia 90…). A region with fewer painters gives its places back. Three hand-kept files in `backend/data/` correct Wikidata:
  - `painters-extra.json` adds the masters Wikipedia under-counts (Chinese, Persian, Mughal, African, Latin American…), each with a note.
  - `painters-exclude.json` drops people Wikidata calls painters who are famous for something else (kings, novelists, inventors), each with a reason.
  - `painters-countries.json` sets a country by art history where Wikidata's facts mislead (van Dyck, Flemish, died in London).
- **Country:** the present-day country that citizenship, death place, birth place, work locations and the state's capital agree on, each weighted, unless a file above sets it. It decides the region, and it is the painter's first country in the catalog. Citizenships of states that no longer exist (Kingdom of France, Duchy of Bavaria) are left out.
- **List:** `backend/data/painters.json`, one painter per line with rank, region and why they are on it. `artists.top_rank` keeps the place, and a painter who drops off the list loses it. The CLI prints the count per region and per country.
- **Details** (`painter-scrape` queue, 50 painters a job): names in every catalog language (Wikidata's `mul` names stand in for English), birth and death years, countries, professions, movements (styles), genres (keywords), a public-domain or CC0 portrait from Commons, and sources (Wikidata, each Wikipedia article, Getty ULAN, RKD). A painter already in the catalog is matched by Wikidata id or name, and keeps the facts it has. Once every batch is done, one job links teachers and influences among the painters we have.

**Step 2, the paintings** (`src/scraping/sources/`, one file per source; `source=` takes the id):

| Source (`id`) | What it reads | A painter's works found by | Images |
|---|---|---|---|
| Wikidata + Commons (`wikidata`) | SPARQL, then the items and their Commons files | creator (P170), the most-linked first | The file's own license: PD or CC0 only, at most 3840 px |
| The Met (`met`) | `v1.1/search` and `v1/objects` | name search, then the artist's Wikidata id | CC0 (`isPublicDomain`) |
| Cleveland Museum of Art (`cleveland`) | the open access API, curators' descriptions included | name, checked against the creator line's birth year | CC0, 3400 px |
| Rijksmuseum (`rijksmuseum`) | Linked Art search and objects; English and Dutch texts | name search, then the maker's ULAN or Wikidata id | Public domain mark, IIIF at 3000 px |
| National Gallery of Art (`nga`) | its open data CSVs on GitHub (no search API) | Wikidata id, in an index of its ~4,000 paintings | CC0, IIIF at 3000 px |

- **Not the Art Institute of Chicago:** it was a source until its firewall (Cloudflare) kept blocking our API calls and image downloads. Its records already in the catalog stay, and Wikidata records still merge into them by its id (P4610).
- **Paintings only:** prints (woodblock prints included), drawings, photographs and objects are left out, and so are works "after", "workshop of", "follower of" or "imitator of" the painter. Wikidata counts paintings, hanging scrolls, handscrolls, miniatures, album leaves and icons; the museums, the works they class as paintings.
- **Wikidata ids for museum records:** a record that doesn't name its Wikidata item gets it from Wikidata, by the museum's id property (P3634 Met, P11110 Cleveland, P13234 Rijksmuseum, P4683 NGA) or by inventory number in that museum. One query a page; without an answer the record goes in as it is.
- **The NGA index:** the first `nga` job of a month downloads some 230 MB of CSV as a stream (about 80 seconds) and keeps the paintings index, about 2 MB gzipped, in Redis (`scraping:nga-index:v1`) for 30 days, for every worker.
- **Keywords:** Wikidata's genres (weight 8), main subjects (7) and depicted things (5); the museums' subject tags (4 to 6). Styles: Wikidata's movements and NGA's styles.

- **Queue:** `painting-scrape` (Bull Board). One job is one page of one painter from one source; it queues the next page until `per-painter` paintings were taken. Job ids make a re-run a no-op; `force=1` runs again.
- **Politeness:** every API request waits for its host's slot (one a second by default, shared by all workers through Redis), sends `SCRAPER_USER_AGENT`, and retries network errors, 429 and 5xx with backoff (Retry-After honoured). Set `SCRAPER_USER_AGENT` to something with a contact, as Wikimedia asks.
- **Merging** (`PaintingIngestService`, one transaction per painting, safe to repeat): a painting is matched by Wikidata id, else by any of its source records, so a museum record and its Wikidata item become one painting. Facts fill what is empty; the museum that keeps a painting is authoritative for its medium, size and inventory number. Titles add missing locales (only catalog languages); styles, keywords, museums and countries are found by Wikidata id or slug, or created. Keyword weights keep the heaviest.
- **Images:** only public domain or CC0 images are imported, with their license, credit and source page; never over an image the painting already has.

## Scraping composers and recordings (classical music)

The top classical composers and their recordings, as mp3, public domain or CC0 only. Two steps, built like the painters':

```bash
make scrape-composers dry-run=1                      # step 1: rank the top 100, save backend/data/composers.json
make scrape-composers from-file=1 wait=1             # fetch their details (after checking the list)
make scrape-recordings wait=1                        # step 2: up to 20 recordings per composer
make scrape-recordings composer=Q7315 per-composer=5 # one composer (Wikidata id)
make scrape-recordings source=archive top=10         # one source, the first 10 composers
```

**Step 1, the composer list** (`src/scraping/composers/`, about 3 minutes):

- **Ranking:** Wikidata composers who died by 1955, ranked by their Wikipedia articles (`artists.popularity`). In 2026 their works are public domain under life + 70, and later composers have few free recordings anyway. A composer needs at least 5 compositions on Wikidata (P86): kings, poets and philosophers called composers have a song or two. One global ranking, no regional places.
- **Hand-kept files** in `backend/data/`, as for painters: `composers-exclude.json` (jazz, blues, tango and country musicians, the few non-composers left), `composers-countries.json` (emigrants such as Bartók and Rachmaninoff, Franco-Flemish masters), `composers-extra.json` (additions, if any).
- **Details** go through the painter pipeline (`painter-scrape` queue): names, years, countries, professions, movements, a free portrait, teachers, and sources, MusicBrainz and IMSLP included. `artists.composer_rank` keeps the place on the list; `top_rank` stays the painters'.

**Step 2, the recordings** (`src/scraping/recordings/`, one file per source):

| Source (`id`) | What it reads | A composer's recordings found by | Audio |
|---|---|---|---|
| Wikimedia Commons (`commons`) | the category API, then each file's info | the category "Audio files of music by …", by English name or Wikidata's Commons category (P373); 73 of the 100 have one | The file's own license, PD or CC0; the original if it's an mp3, else Commons' mp3 transcode of the Ogg file |
| Internet Archive (`archive`) | `advancedsearch.php`, then each item's metadata | items whose title names the composer, most downloaded first | Items under a public domain mark or dedication, or CC0; their VBR mp3s |

- **Order:** Commons first, its titles are better; once a composer has no more there, the Internet Archive fills up to `per-composer` new tracks. Only new tracks count, so a re-run or a recording both sources have doesn't use up the limit.
- **What is left out:** MIDI, video and files under 30 s on Commons. On the Archive: audiobooks (LibriVox biographies of composers), podcasts and radio, titles of remixes, interviews, lectures and shows, files under a minute, and files over an hour (mixes like "The Best of…").
- **Albums:** an Archive item is an album, with its tracks in order and its scanned sleeve as cover.
- **Merging** (`RecordingIngestService`): a track per recording, with its title (the composer's name trimmed from it), the composer as its only credit, the `classical` genre and its source record. A track is found again by source record or by mp3 URL. The mp3 goes through the audio import with its license and credit (the performers, as the source names them).
- **Queue:** `recording-scrape`. One job is one page of one composer from one source. Downloads from archive.org go at one a second, from Wikimedia at one every two seconds (`IMAGE_HOST_RATES`).
- **Known gaps:** a recording on both Commons and the Archive under different URLs becomes two tracks. Composers who share a surname (the Bachs, the Strausses) can get each other's Archive items, since the search is by surname.

## Scraping writers and books (literature)

The world's top writers and their novels and poems in English, public domain only: works written in English, and old English translations. Books are epubs; single poems are kept as text. Two steps, built like the composers':

```bash
make scrape-writers limit=600 dry-run=1               # step 1: rank the top 600, save backend/data/writers.json
make scrape-writers from-file=1 wait=1                # fetch their details (after checking the list)
make scrape-literature wait=1                         # step 2: up to 30 books and poems per writer
make scrape-literature source=wikisource-poems per-writer=1000  # every poem text
make scrape-literature writer=Q7243 per-writer=5      # one writer (Wikidata id)
```

**Step 1, the writer list** (`src/scraping/writers/`, about 5 minutes):

- **Ranking:** Wikidata writers, novelists and poets of any language who died by 1955, with more than 30 Wikipedia articles, ranked by them. A writer needs at least 3 novels or poems on Wikidata: a work counts when its class (P31) or its form (P7937) is novel, poem, poetry collection or epic poem. One worldwide list; `artists.writer_rank` keeps the place on it.
- **Hand-kept files** in `backend/data/`: `writers-exclude.json` (philosophers, rulers and theologians called writers), `writers-extra.json` (writers Wikidata files too few works for, such as Gogol), and `writers-countries.json` if needed.

**Step 2, the books** (`src/scraping/literature/`):

| Source (`id`) | What it reads | A writer's books found by | File |
|---|---|---|---|
| Project Gutenberg (`gutenberg`) | the catalog CSV, read once a month into Redis; the writer's works and languages on Wikidata | an author proper in the catalog with a shared name word and the same life years (give or take two) | the epub3 with images, `license pd`, credit "Project Gutenberg" |
| English Wikisource (`wikisource`) | the en.wikisource pages of the writer's Wikidata works and of their editions (P629), and the versions a "translations" page lists | the work's Wikidata item | an epub3 from ws-export, `license pd`, credit "Wikisource"; editions Gutenberg has are left out |
| English Wikisource poems (`wikisource-poems`) | the same pages, for single poems (Wikidata's only kind for them is poem) | the work's Wikidata item, and the page header's author | none: the poem's text, from the page's poem blocks, goes to `poem_texts` |

- **What is taken:** novels and poems (a poetry collection is a poem), not plays, stories or essays. A text is matched to the writer's Wikidata work by its Gutenberg ids (P2034), else by title (volumes and parts included), else judged by the catalog's shelves.
- **Translations:** a text the catalog marks as translated, or any text of a writer who wrote in another language, needs every translator named and dead by 1955 (life + 70). Otherwise it is left out. Wikisource's translators come from the edition's Wikidata item (P655), else the page header, with death years from their Author pages.
- **Books and poem texts:** a collection or a long poem is a book; a single poem is not (a one-poem epub is a page), so its text is kept instead, one English text per poem.
- **Order:** works with a Wikidata item first, the most linked first, then the catalog's other novels and poems. One edition per work and translators: other volumes or illustrated copies are left out. Only new books count towards `per-writer`.
- **Merging** (`LiteratureIngestService`): the work is found by Wikidata id, source record, or the writer's work of the same title, so two translations of a novel are two books of one novel. A new work gets its English title, the writer as its only credit, its original language and its year. A language the catalog lacks (Latin, Persian) is added with `is_locale = false`, so scrapers don't start asking for names in it. Books keep no credits: the translator is only checked, not stored.
- **Queue:** `literature-scrape`, the shared works queue (`src/scraping/works/`). Gutenberg epubs download at one every two seconds and ws-export ones at one every three (`IMAGE_HOST_RATES`). The writer's languages are saved (`artist_languages`) the first time they are looked up, for the catalog's writer-by-language filter.

## Pictures of works and artists (Wikimedia)

Novels, poems, books and artists (writers, composers, painters) that have no picture get one from Wikimedia:

1. the work's or person's own Wikidata image (P18);
2. for a work, else an image of one of its editions (P629, often a first edition's title page);
3. else the main image of its English Wikipedia article.

Only Commons files that are public domain or CC0 are taken (Wikipedia's non-free covers aren't on Commons), with their credit and source page. A book with no cover takes the picture of a work it holds. Images are imported like any other (deduplicated, processed by the worker). Running it again only fills what is still missing; a picture attached by hand is never replaced.

```bash
make scrape-pictures                       # everything
make scrape-pictures kind=novel limit=20   # a trial run
```

## Images on an external drive

A full scrape stores tens of gigabytes of images (originals up to 5 MB each, plus their AVIF versions). When the internal disk can't hold them, S3 storage can keep its data on an external drive.

- **An APFS disk image on the drive.** S3 storage (RustFS) needs a file system with proper permissions and attributes, which exFAT lacks. An APFS sparse bundle works on any drive, takes only the space actually used, and leaves the drive's other files alone:
  ```bash
  hdiutil create -size 500g -type SPARSEBUNDLE -fs APFS -volname iskusstvo-data /Volumes/<drive>/iskusstvo-data.sparsebundle
  hdiutil attach /Volumes/<drive>/iskusstvo-data.sparsebundle   # mounts /Volumes/iskusstvo-data
  mkdir -p /Volumes/iskusstvo-data/s3
  ```
- **Turn it on in `.env`:** `COMPOSE_FILE=compose.yaml:compose.ssd.yaml`, `S3_DATA_DIR=/Volumes/iskusstvo-data/s3` and `SSD_IMAGE=/Volumes/<drive>/iskusstvo-data.sparsebundle`. `compose.ssd.yaml` then mounts that folder into the s3 container in place of the `s3data` volume.
- **Moving existing data:** stop s3, copy the volume into the folder, and start it again:
  ```bash
  docker compose stop s3
  docker run --rm -v iskusstvo_s3data:/from:ro -v /Volumes/iskusstvo-data/s3:/to alpine cp -a /from/. /to/
  docker compose up -d s3
  ```
- **After a restart or replugging the drive:** run `make ssd` before `make up`. With the image not mounted, s3 refuses to start: it never starts empty on the internal disk.

## Enriching with Claude (steps 3 and 4)

A local Claude Code adds what the sources lack: biographies of painters, composers and writers, descriptions of paintings (written from the image), novels, poems and pieces of music, keywords, moods, styles, professions, countries, and missing names and titles. It works through the app's MCP server, one item per run, so a run is short and usage is spread out.

```bash
make enrich-status                      # what is left: to do, enriched, claimed, skipped
make enrich-artists count=5             # step 3: five artists (painters, composers, writers), the best-ranked first
make enrich-paintings count=5           # step 4: five paintings (only those whose image is ready)
make enrich-novels count=5              # five novels, their writers' best-ranked first
make enrich-poems count=5               # five poems (a poem's text is shown when the catalog has it)
make enrich-tracks count=5              # five pieces of music, their composers' best-ranked first
make night until=07:00                  # every kind in turn until 07:00, the Mac kept awake
make night until=none                   # until nothing is left

# The model per kind: Haiku where the image or the text grounds it, Sonnet for novels.
ENRICH_MODEL=haiku ENRICH_MODEL_novel=sonnet make night until=none
```

- **Needs:** the dev stack up, and Claude Code installed and signed in (`claude`). Night mode uses your Claude plan's limits, shared with your interactive sessions.
- **MCP server** (`backend/src/mcp/`, `backend/src/enrichment/`): Streamable HTTP at `https://api.<domain>/mcp`. It has no auth, so the api serves it only with `MCP_ENABLED=true`, which only `compose.yaml` sets. Never set it in production. Tools: `enrichment_status`, `skip_enrichment`, and `next_<kind>_to_enrich` / `save_<kind>_enrichment` for each kind: `artist`, `painting` (the facts and the image, 800 px JPEG), `novel`, `poem` (with its text, English if the catalog has it, up to 4,000 characters), `track` (with its album, genres and length). Prompts: `enrich-<kind>`, the instructions a run starts with (`cli enrich:prompt <kind>` prints them).
- **A run** (`scripts/enrich.sh <kind>`): `claude -p` with only the enrichment tools (no shell, files or web), from a temp folder. It trusts mkcert's CA through `NODE_EXTRA_CA_CERTS`. `ENRICH_MODEL` picks a model, `ENRICH_MODEL_<kind>` one for a kind (`ENRICH_MODEL_novel=sonnet`).
- **Claims:** taking an item claims it for 10 minutes, so parallel runs never take the same one, and a crashed run's claim runs out. An item Claude can't enrich reliably is skipped with a reason; `docker compose exec api pnpm cli enrich:unskip artist` offers the skipped ones again.
- **Languages:** texts, names and keywords are written only in `ENRICH_LOCALES` (default `en`; `ENRICH_LOCALES=en,ru` adds Russian). Each item lists them as `locales`, and a save ignores any other language.
- **What a save may change:** it only adds.
  - A biography or description is written where there is none, where there is only a label under 150 characters (Wikidata's "painting by Vincent van Gogh"), or where AI wrote the one there. A text a person or a museum wrote is never replaced.
  - Names and titles only fill missing languages; years only when unknown.
  - Styles, professions and moods must be in the catalog (Claude gets the lists). Keywords are created. A keyword weight a source gave stays.
  - The answer lists what was saved and what was ignored and why, and Claude fixes its mistakes once.
- **Provenance:** every save is kept in `enrichments` (the payload as sent, agent `claude`), and the item gets a `claude` source.
- **Night mode** (`scripts/night.sh`): every kind in turn (`ENRICH_KINDS="artist painting novel poem track"` to choose; a kind named twice gets twice the turns), until a time or `until=none`, with `ENRICH_INTERVAL` seconds between runs (20). On a usage limit it waits until the reset time Claude Code names, plus a minute, or else `ENRICH_BACKOFF` (30 minutes, doubling up to 4 hours). It stops if the limit outlasts the `until` time, and stops when nothing is left. One line per item in `logs/night-<date>.log`. To start it every evening by itself, install `scripts/night.plist.example` as a launchd agent (the file says how).

## Accounts

Sign up with name, email, optional country and a password, or with Google; sign in with either.
Sessions are a `__Host-sid` cookie on the site (`@nestjs/authentication`; only the token's hash
is stored, in `auth_sessions`). The API's routes:

| Route | What it does |
|---|---|
| `POST /auth/sign-up`, `/auth/sign-in`, `/auth/sign-out` | 10 tries a minute per address and IP; a wrong password and an unknown address get the same answer |
| `POST /auth/verify-email`, `/auth/verify-email/resend` | the confirmation link (24 h, once), and a new one |
| `POST /auth/forgot-password`, `/auth/reset-password` | always 204, whoever asks; the link works once, for an hour, and ends every other session |
| `GET /auth/oidc/google/login`, `…/callback` | Google sign-in, or `?link=true` to connect Google to the signed-in user |
| `PATCH /account/profile`, `POST /account/password`, `POST`/`DELETE /account/avatar` | the account page; an avatar is stored as a 512 px AVIF |
| `me` (GraphQL) | who is signed in, or null |

- **An account works at once**; a link mailed at sign-up confirms the address.
- **Google and an existing account:** a Google sign-in with the address of a confirmed account
  joins it. If the account's owner never confirmed the address, Google's word wins: the account
  is confirmed, its password goes and its sessions end (someone who registered your address
  first loses it). A new Google account gets a made-up password nobody knows; "Set a password"
  on the account page gives it one.

### Likes, favorites, galleries, playlists and reading

What a member does with the catalog, all in GraphQL (guests get 401 on a write):

| What | API | Notes |
|---|---|---|
| Likes | `like` / `unlike(item)`, `workStates(items)`, `me.likes` | public counts; paintings, music, poems, novels, artists, and public collections (`likeCollection`) |
| Favorites | `favorite` / `unfavorite(item)`, `me.favorites` | private bookmarks, the same kinds |
| Galleries and playlists | `createCollection`, `updateCollection`, `deleteCollection`, `addToCollection`, `removeFromCollection`, `moveInCollection`, `collection(id)`, `me.collections(type)` | a gallery mixes paintings, music, poems and novels; a playlist holds music, in order. Public (anyone with the link) or private (others get "not found"). 200 per member, 500 works each |
| Reading | `saveReadingPlace`, `markBookRead` / `markBookUnread`, `readingProgress(bookId)`, `me.reading(status)` | the place read last wins, by when it was read; 98% through marks a book read |
| Feed for you | `forYou(after, length)` | pages of 12 (8 paintings, 2 pieces, a poem, a novel), up to 200 pages; see below |
| Related works | `related(item, kind, first, offset)` | ranked like the feed, from one work (or artist) instead of a member's likes; only works that share something, up to 480; the painting page's "More like this" |

**The feed for you** ranks each kind on its own by what a work shares with the member's likes:
artists ×4 (liking an artist counts as liking their work), styles ×2, moods ×1, and keywords by
both works' weights. Works they liked are left out; each further work by one artist counts a
quarter less, so the feed goes round the artists. Ties and unrelated works follow by how many
members like them, then in a shuffle fixed for the visitor and the day: a guest gets the most
liked works, then all the rest. It picks only works ready to show (`catalog/salon/shown.ts`,
shared with the salon).

An item is `{ kind, id }`; a work removed from the catalog drops out of every list. Writes are
limited to 60 a minute per member. A member deleted from the database takes all of it with them
(foreign keys).

### Mail

Locally every mail goes to Mailpit: open https://mail.iskusstvo.test. For real mail, verify your
sending domain at [Resend](https://resend.com), then in `.env`:

```
MAIL_TRANSPORT=resend
MAIL_FROM=pagesiq <hello@your-domain>
RESEND_API_KEY=re_…
```

and `docker compose up -d api`. The API refuses to start with `resend` and no key.

### Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an
   OAuth client of type **Web application**, with the redirect URI
   `https://<your site>/auth/oidc/google/callback` (it goes through the site, so the session
   cookie lands there).
2. Put its `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, then
   `docker compose up -d api`. The "Continue with Google" button appears; without both, it
   doesn't.

Google accepts redirect URIs only on a public domain or `localhost`, so not on
`iskusstvo.test`. To try it locally, serve the site under a name that public DNS resolves to
127.0.0.1 (such as `iskusstvo.127.0.0.1.sslip.io`, with its own Traefik rule and certificate)
and register that one. The tests cover the flow without Google: the account rules with made-up
profiles, the routes with the OIDC service stubbed.

## Catalog: artists, paintings, music and literature

```mermaid
erDiagram
  artists ||--o{ artist_translations : "name, biography per locale"
  artists ||--o{ artist_images : ""
  image_uploads ||--o| artist_images : "one artist per image"
  artists }o--o{ styles : artist_styles
  artists }o--o{ countries : artist_countries
  artists }o--o{ keywords : artist_keywords
  artists }o--o{ professions : artist_professions
  artists }o--o{ languages : "artist_languages (writers)"
  paintings ||--o{ painting_translations : "name, description per locale"
  paintings }o--o{ artists : "painting_artists (none = anonymous)"
  paintings }o--o{ styles : painting_styles
  paintings }o--o{ keywords : painting_keywords
  paintings }o--o{ moods : painting_moods
  paintings |o--o| image_uploads : "one image"
  languages ||--o{ artist_translations : locale
  languages ||--o{ painting_translations : locale
  styles }o--o{ art_types : style_art_types
  music_tracks ||--o{ music_track_translations : "title, description, lyrics per locale"
  music_tracks }o--o{ artists : "music_track_artists (credit order)"
  music_tracks }o--o{ styles : music_track_styles
  music_tracks }o--o{ music_genres : music_track_genres
  music_tracks }o--o{ keywords : "music_track_keywords (weighted)"
  music_tracks }o--o{ languages : "music_track_languages (sung in)"
  music_tracks |o--o| audio_uploads : "one mp3"
  music_tracks }o--o| image_uploads : cover
  novels }o--|| languages : "written in"
  novels ||--o{ novel_translations : "title, description per locale"
  novels }o--o{ artists : "novel_artists (authors)"
  novels }o--o{ styles : novel_styles
  novels }o--o{ keywords : "novel_keywords (weighted)"
  poems }o--|| languages : "written in"
  poems }o--o{ artists : "poem_artists (authors)"
  books }o--|| languages : "one language"
  books }o--o{ novels : "book_novels (position, pages)"
  books }o--o{ poems : "book_poems (position, pages)"
  books |o--o| document_uploads : "one pdf or epub"
  books }o--o| image_uploads : cover
```

Poems have the same translations, styles, keywords and moods tables as novels (`poem_translations`, `poem_styles`, `poem_keywords`, `poem_moods`); the diagram leaves them out, and shows moods for paintings only (tracks and novels have `music_track_moods` and `novel_moods`).

- **Years:** artists have `birth_year`/`death_year`. A painting, a music track, a novel, a poem or a book has `year_from`/`year_to` (1665 is 1665–1665) and `year_circa`. Years are signed (negative = BCE) and null when unknown; the database checks their order.
- **Translations:**
  - Names and long texts of artists, paintings and tracks (including lyrics) are rows in `*_translations`, one per locale.
  - Short labels of lookups (styles, moods, countries, keywords, professions, art types, music genres, languages) are a `names` jsonb, e.g. `{"en": "Baroque", "ru": "Барокко"}`.
  - English is the required fallback.
- **Professions and art types:** `professions` is what an artist does (painter, writer, poet…); `art_types` are kinds of art (painting, music, novel, poem, film…). `style_art_types` says which kinds of art a style applies to: Romanticism → painting, music, novel, poem; Ukiyo-e → painting, graphic art.
- **Provenance:** artists, paintings, countries, styles, keywords, moods, professions and museums can carry a `wikidata_id` (Q-id, unique): the key that merges what several sources say about one thing. `artist_sources` and `painting_sources` keep each record a row came from (Wikidata item, museum object, Wikipedia article as `en:Title`…), unique by (source, external id). A painting has its `medium` (translated), `width_cm`/`height_cm`, `museum_id` (the `museums` lookup) and `inventory_number`; an image its `license` (`pd` or `cc0`), `credit` and `source_page_url`. `artist_relations` links teachers and influences (`teacher`, `influence`), read both ways in GraphQL (`teachers`/`students`, `influencedBy`/`influenced`).
- **Moods:** `moods` (calm, joyful, melancholic…) are shared by every kind of work, so one mood finds paintings, music, novels and poems alike. A work can have several (`painting_moods`, `music_track_moods`, `novel_moods`, `poem_moods`).
- **Music:** tracks reuse artists, styles, keywords (weighted per track, like paintings) and languages (what a track is sung in; none means instrumental), and add `music_genres` (classical, opera, jazz…). A track's mp3 is an `audio_uploads` row (see Audio import); one file belongs to one track. An album (`music_albums`) holds tracks in order (`album_id`, `album_position`) and has its own cover; tracks and albums keep their source records (`music_track_sources`, `music_album_sources`). GraphQL: `musicAlbum(slug)`, `musicAlbums`, `MusicTrack.album` and `position`, and an `album` filter on `musicTracks`.
- **Literature:**
  - A novel or a poem is the work, not an edition. It has its slug, years, authors, styles and keywords, and `language_code`: the language it was written in. A novel's text is not in the database, only in book files. A poem, being short, can also keep its text as plain text in `poem_texts`: one row per language, each marked with its language code; the row in the poem's own language is the original, the others are translations.
  - A book is one edition in exactly one language, with its pdf or epub (`document_uploads`, one file per book), a cover and an optional unique ISBN. Its title and texts are as printed, so a book has no translations table: a translation is another book.
  - `book_novels`/`book_poems` list a book's works in order, with the pdf pages each takes. The pages are both set or both null (an epub has none), and `page_end >= page_start >= 1`. A work is in many books, once per book, and can't be deleted while a book contains it. A work in a book whose language differs from the work's own is a translation (`isTranslation` in GraphQL).
  - The page count is known only once a file is imported, so the database can't check a range against it: `BooksRepository.pageRangeProblems()` lists the ranges that go past the last page.
- **Adding a language** is data, not a migration:
  - Add it to `LANGUAGES` in `backend/src/db/seed.ts` (or insert into `languages`).
  - Add translation rows, and add its key to the lookup `names`.
  - Anything not translated falls back to English.
- **Seed:** `make seed` loads reference data (languages, countries, professions, art types, styles and their art types, music genres, moods, keywords). `make seed demo=1` adds Vermeer and Hokusai with one painting each, linking images already imported.

The GraphQL API is read-only and public. Every query takes an optional `locale` (ISO 639, default `en`), and nested fields use the same one:

```graphql
{
  artist(slug: "katsushika-hokusai", locale: "ru") {
    name birthYear deathYear
    styles { name } countries { name } professions { name }
    paintings { name year { from to circa } image { urls { image } } }
  }
  paintings(first: 10, filter: { style: "baroque", yearFrom: 1650, yearTo: 1700 }) {
    edges { node { slug name artists { name } } }
    pageInfo { hasNextPage endCursor }
  }
  styles(artType: "poem", locale: "ru") { slug name artTypes { name } }
  artTypes { slug name }
  musicTracks(filter: { genre: "classical", language: "ru" }, locale: "ru") {
    edges { node { title lyrics genres { name } artists { name } audio { url durationMs } } }
  }
  musicGenres(locale: "ru") { slug name }
  moods(locale: "ru") { slug name }
  # Everything with one mood, every kind of work in one request:
  calmPaintings: paintings(filter: { mood: "calm" }) { edges { node { name moods { name } } } }
  calmMusic: musicTracks(filter: { mood: "calm" }) { edges { node { title } } }
  calmNovels: novels(filter: { mood: "calm" }) { edges { node { title } } }
  calmPoems: poems(filter: { mood: "calm" }) { edges { node { title } } }
  novel(slug: "war-and-peace", locale: "ru") {
    title originalLanguage { name } artists { name }
    books(language: "fr") { book { title isbn file { url format pageCount } } pageStart pageEnd isTranslation }
  }
  poem(slug: "the-wave", locale: "ru") {
    title texts { text isTranslation language { code name } }   # or texts(language: "ru")
  }
  book(slug: "tolstoy-and-friends") {
    title language { code }
    contents { position pageStart pageEnd isTranslation novel { title } poem { title } }
  }
}
```

Lists are newest first and paged by cursor (`first`, `after`). Artists can be filtered by `style`, `profession`, `country`, `keyword` and `language`; paintings by `artist`, `style`, `keyword`, `mood`, `museum` and an overlapping `yearFrom`/`yearTo` range; music tracks by `artist`, `style`, `genre`, `keyword`, `mood`, `language` and years; novels and poems by `artist`, `style`, `keyword`, `mood`, original `language` and years; books by `language` and the `novel` or `poem` they contain. `styles` lists every style, or with `artType` only the styles of that kind of art; `Style.artTypes` is also available on the styles of artists and paintings. Lookup lists are sorted by English name. Nested fields are batched per request with DataLoader, so a page costs a fixed number of queries whatever its size.

## Operations

| What | Where |
|---|---|
| Queue dashboard (Bull Board) | `https://api.iskusstvo.test/admin/queues`, any user name, `ADMIN_API_KEY` as the password |
| API health | `/health/live` (process), `/health/ready` (Postgres, Redis, S3, outbox backlog) |
| Worker health | `http://worker:3001/health/ready` inside the network (the BullMQ worker is running + dependencies) |
| Traces and metrics | `make obs`, then `https://grafana.iskusstvo.test` (admin/admin) |

Compose uses the readiness endpoints as healthchecks, so `docker compose ps` shows `api` and `worker` as healthy only when they can work. They map directly to Kubernetes probes.

**OpenTelemetry** is off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set. `make obs` starts [Grafana LGTM](https://github.com/grafana/docker-otel-lgtm) (collector, Tempo, Prometheus, Loki and Grafana in one container) and points the api and worker at it. One trace follows an import from `POST /graphql` through the outbox and the queue into the worker, its download and the S3 uploads. Custom metrics: `image_import.duration`, `image_import.downloaded_bytes`, `image_import.outcomes`.

The Nest scaffold also includes `ObserveModule` (NestJS Observe, a hosted service; inactive until `npx @nestjs/observe link`). The two overlap: OpenTelemetry is vendor-neutral and runs locally, Observe is managed. Keep the one you prefer.

**Production image:** `make image` builds the `prod` stage of `docker/backend/Dockerfile`: compiled JS and production dependencies only, running as the non-root `node` user (~520 MB, of which ~240 MB is the Node base image). The same image runs the API (default), the worker (`node --import ./dist/otel.js dist/worker.js`) and migrations (`node dist/db/migrate.js`).

## Tests

```bash
make test       # unit (no services needed; also: cd backend && pnpm test)
make test-int   # integration: real Postgres, Redis, S3 (test DB, Redis db 1, test bucket)
make test-e2e   # GraphQL API + worker end to end
make test-all   # everything + coverage → backend/coverage/report/index.html
```

Frontend, in `frontend/`:

```bash
pnpm test       # Vitest: epub reading, reader settings, bookmarks, text helpers
pnpm typecheck  # route types (next typegen) + tsc
pnpm lint
pnpm build
```
