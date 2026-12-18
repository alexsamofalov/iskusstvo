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
make upload file=painting.jpg                                    # a local file (several: file="a.jpg b.png")
```

### Uploading a file

Files go **straight to S3** through a presigned URL; the API never handles the bytes. After that, an upload goes through the same pipeline as a URL import (dedup, variants, retries).

```
1. createImageUpload(input: { contentType, size })  → image (AWAITING_UPLOAD) + upload { url, method, headers, expiresAt }
2. PUT <url> with those headers, body = the file    → S3 raw/incoming/<id>  (S3 refuses any other size or type)
3. completeImageUpload(id)                          → PENDING: queued through the outbox, like importImage
```

- The signature covers the content type and the **exact** size, so S3 itself rejects anything else. Allowed: JPEG, PNG, WebP, AVIF, GIF, TIFF, up to `IMAGE_IMPORT_MAX_BYTES`. The URL is valid for `IMAGE_UPLOAD_URL_TTL_SEC` (15 min).
- Browsers can send the PUT from `https://iskusstvo.test`: `s3-init` sets a CORS rule on the bucket for that origin (PUT, `content-type`).
- URLs are signed for `S3_UPLOAD_ENDPOINT` (default `S3_PUBLIC_ENDPOINT`): a signature covers the host, so it must be the one clients reach.
- When the image is ready, the file is copied to the image's private original and removed from `incoming/`. A file that isn't a valid image is dropped; after transient errors it's kept, and `completeImageUpload` retries it.
- Images have a `source` (`URL` or `UPLOAD`); uploads have no `originalUrl`.
- An upload whose file never arrives (or is never completed) is removed by the maintenance job, an hour after its URL expired.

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
