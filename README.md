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
| `raw_image` | the original bytes, untouched, private (`raw/…`) |
| `image` | AVIF, fits inside 2560×2560 |
| `desktop_thumb` / `mobile_thumb` | AVIF, 800 / 480 px wide |
| `image_social` | JPEG 1200×630 (Open Graph); the whole painting on its dominant color |
| `dominant_color`, `placeholder` | `#rrggbb` and a [ThumbHash](https://evanw.github.io/thumbhash/) (~25 bytes): paint a blurred box before the image loads |

- **Versioned URLs:** public keys carry a hash of their bytes (`image.cb165667.avif`), so `Cache-Control: immutable` is safe. `reprocessImage(id)` re-encodes from the stored original (no new download), writes new keys and deletes the old ones. Originals and bucket listings return 403.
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

- For a URL in our own bucket (public or internal endpoint, query string ignored), the worker **reads the file from storage** instead of downloading it, and **that file becomes the image's original as it is**: no copy under `images/<id>/original.*`. The pipeline never deletes it; reprocessing reads it again.
- `original_url` is stored in one canonical form (`https://s3.<domain>/<bucket>/raw/<key>`), so the same file is one image.
- Only `raw/` is accepted: `public/` holds generated files. The same size limit as downloads applies (`IMAGE_IMPORT_MAX_BYTES`).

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
- GraphQL: `importAudio(url, retryFailed)` (admin key) and `audio(id) { status url durationMs … }`.

## Catalog: artists, paintings and music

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
```

- **Years:** artists have `birth_year`/`death_year`. A painting or a music track has `year_from`/`year_to` (1665 is 1665–1665) and `year_circa`. Years are signed (negative = BCE) and null when unknown; the database checks their order.
- **Translations:**
  - Names and long texts of artists, paintings and tracks (including lyrics) are rows in `*_translations`, one per locale.
  - Short labels of lookups (styles, countries, keywords, professions, art types, music genres, languages) are a `names` jsonb, e.g. `{"en": "Baroque", "ru": "Барокко"}`.
  - English is the required fallback.
- **Professions and art types:** `professions` is what an artist does (painter, writer, poet…); `art_types` are kinds of art (painting, music, novel, poem, film…). `style_art_types` says which kinds of art a style applies to: Romanticism → painting, music, novel, poem; Ukiyo-e → painting, graphic art.
- **Music:** tracks reuse artists, styles, keywords (weighted per track, like paintings) and languages (what a track is sung in; none means instrumental), and add `music_genres` (classical, opera, jazz…). A track's mp3 is an `audio_uploads` row (see Audio import); one file belongs to one track. Albums come later.
- **Adding a language** is data, not a migration:
  - Add it to `LANGUAGES` in `backend/src/db/seed.ts` (or insert into `languages`).
  - Add translation rows, and add its key to the lookup `names`.
  - Anything not translated falls back to English.
- **Seed:** `make seed` loads reference data (languages, countries, professions, art types, styles and their art types, music genres, keywords). `make seed demo=1` adds Vermeer and Hokusai with one painting each, linking images already imported.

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
}
```

Lists are newest first and paged by cursor (`first`, `after`). Artists can be filtered by `style`, `profession`, `country`, `keyword` and `language`; paintings by `artist`, `style`, `keyword` and an overlapping `yearFrom`/`yearTo` range; music tracks by `artist`, `style`, `genre`, `keyword`, `language` and years. `styles` lists every style, or with `artType` only the styles of that kind of art; `Style.artTypes` is also available on the styles of artists and paintings. Lookup lists are sorted by English name. Nested fields are batched per request with DataLoader, so a page costs a fixed number of queries whatever its size.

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
