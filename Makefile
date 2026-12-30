include .env
export

HOSTS := $(DOMAIN) api.$(DOMAIN) traefik.$(DOMAIN) mail.$(DOMAIN) s3.$(DOMAIN) s3-console.$(DOMAIN) grafana.$(DOMAIN) pgadmin.$(DOMAIN)
CERTS := docker/traefik/certs

.PHONY: help scaffold certs hosts dev up down logs ps reset migrate seed import import-audio import-book attach-image test test-int test-e2e test-all obs image enrich-artists enrich-paintings enrich-novels enrich-poems enrich-tracks enrich-status night ssd reading-time reprocess-images

help: ## Show this help
	@grep -hE '^[a-z0-9-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

scaffold: ## Create backend/ + frontend/ in a throwaway Node container (apps="backend" for one)
	docker run --rm -it -v "$(CURDIR)":/work -w /work -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
		node:24-alpine sh docker/scripts/scaffold.sh $(apps)

certs: ## Generate local TLS certs with mkcert (run `mkcert -install` once first)
	mkcert -cert-file $(CERTS)/local.pem -key-file $(CERTS)/local-key.pem "$(DOMAIN)" "*.$(DOMAIN)"

hosts: ## Print the /etc/hosts line to add
	@echo "127.0.0.1  $(HOSTS)"

dev: ## Start everything with hot reload (Compose Watch)
	docker compose up --build --watch

up: ## Start everything in background (no watch)
	docker compose up -d --build

down: ## Stop containers (data kept)
	docker compose down

logs: ## Follow logs
	docker compose logs -f

ps: ## Show service status
	docker compose ps -a

reset: ## Stop and DELETE volumes (db, redis, s3 data)
	docker compose down -v

migrate: ## Apply DB migrations (generate new ones on the host: cd backend && pnpm db:generate)
	docker compose run --rm migrate

seed: ## Catalog reference data (languages, countries, styles…); add demo=1 for sample artists
	docker compose exec api pnpm db:seed $(if $(demo),--demo)

import: ## Queue image imports: make import url="https://…" (or file=urls.txt, add retry=1)
	docker compose exec api pnpm cli images:import \
		$(if $(retry),--retry-failed) $(if $(file),--file $(file)) $(url)

attach-image: ## Attach an image: make attach-image target=artist|track|album|book|novel|poem slug=… url="https://…" [license=pd|cc0 credit=…]
	docker compose exec api pnpm cli images:attach $(target) $(slug) "$(url)" \
		$(if $(license),--license $(license)) $(if $(credit),--credit "$(credit)")

import-audio: ## Queue mp3 imports: make import-audio url="https://…" (or file=urls.txt, add retry=1)
	docker compose exec api pnpm cli audio:import \
		$(if $(retry),--retry-failed) $(if $(file),--file $(file)) $(url)

import-book: ## Queue book file imports (pdf, epub): make import-book url="https://…" (or file=urls.txt, add retry=1)
	docker compose exec api pnpm cli documents:import \
		$(if $(retry),--retry-failed) $(if $(file),--file $(file)) $(url)

scrape-painters: ## Step 1: rank the top painters and queue their details: make scrape-painters [limit=1000] [from-file=1] [dry-run=1] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:painters \
		$(if $(limit),--limit $(limit)) $(if $(from-file),--from-file) $(if $(dry-run),--dry-run) \
		$(if $(force),--force) $(if $(wait),--wait)

scrape-composers: ## Step 1 for music: rank the top classical composers and queue their details: make scrape-composers [limit=100] [from-file=1] [dry-run=1] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:composers \
		$(if $(limit),--limit $(limit)) $(if $(from-file),--from-file) $(if $(dry-run),--dry-run) \
		$(if $(force),--force) $(if $(wait),--wait)

scrape-writers: ## Step 1 for literature: rank the world's top writers and queue their details: make scrape-writers [limit=300] [from-file=1] [dry-run=1] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:writers \
		$(if $(limit),--limit $(limit)) $(if $(from-file),--from-file) $(if $(dry-run),--dry-run) \
		$(if $(force),--force) $(if $(wait),--wait)

scrape-recordings: ## Step 2 for music: queue the composers' free recordings (mp3): make scrape-recordings [source=commons] [composer=Q7315] [top=10] [per-composer=20] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:recordings \
		$(if $(source),--source $(source)) $(if $(composer),--composer $(composer)) $(if $(top),--top $(top)) \
		$(if $(per-composer),--per-composer $(per-composer)) $(if $(force),--force) $(if $(wait),--wait)

scrape-literature: ## Step 2 for literature: queue the writers' novels and poems as English epubs: make scrape-literature [source=gutenberg] [writer=Q7243] [top=10] [per-writer=30] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:literature \
		$(if $(source),--source $(source)) $(if $(writer),--writer $(writer)) $(if $(top),--top $(top)) \
		$(if $(per-writer),--per-writer $(per-writer)) $(if $(force),--force) $(if $(wait),--wait)

scrape-pictures: ## Pictures of works and artists from Wikimedia: make scrape-pictures [kind=novel|poem|book|artist] [limit=N]
	docker compose exec api pnpm cli scrape:pictures \
		$(if $(kind),--kind $(kind)) $(if $(limit),--limit $(limit))

recheck-recordings: ## Check Internet Archive albums against the matching rule; apply=1 recredits and deletes: make recheck-recordings [apply=1]
	docker compose exec api pnpm cli recordings:recheck $(if $(apply),--apply)

scrape-paintings: ## Step 2: queue painters' paintings: make scrape-paintings [per-painter=30] [source=met] [painter=Q5582] [top=100] [force=1] [wait=1]
	docker compose exec api pnpm cli scrape:paintings \
		$(if $(per-painter),--per-painter $(per-painter)) $(if $(source),--source $(source)) \
		$(if $(painter),--painter $(painter)) $(if $(top),--top $(top)) $(if $(force),--force) $(if $(wait),--wait)

reading-time: ## Count the words of stored book files and set books' reading time (all=1: every file again)
	docker compose exec api pnpm cli books:reading-time $(if $(all),--all)

reprocess-images: ## Remake stored images from their originals in the background (wider=<px>: only wider ones)
	docker compose exec api pnpm cli images:reprocess $(if $(wider),--wider-than $(wider))

ssd: ## Mount the external drive's disk image that holds S3 data (SSD_IMAGE in .env)
	@test -n "$(SSD_IMAGE)" || { echo "Set SSD_IMAGE in .env (see README, Images on an external drive)"; exit 1; }
	@test -e "$(SSD_IMAGE)" || { echo "$(SSD_IMAGE) not found: is the drive connected?"; exit 1; }
	@test -d "$(S3_DATA_DIR)" && echo "Already mounted: $(S3_DATA_DIR)" || hdiutil attach "$(SSD_IMAGE)"

enrich-artists: ## Step 3: enrich artists (painters, composers, writers) with a local Claude, one per run: make enrich-artists [count=1]
	scripts/enrich.sh artist $(or $(count),1)

enrich-paintings: ## Step 4: enrich paintings with a local Claude, one per run: make enrich-paintings [count=1]
	scripts/enrich.sh painting $(or $(count),1)

enrich-novels: ## Enrich novels with a local Claude, one per run: make enrich-novels [count=1]
	scripts/enrich.sh novel $(or $(count),1)

enrich-poems: ## Enrich poems with a local Claude, one per run: make enrich-poems [count=1]
	scripts/enrich.sh poem $(or $(count),1)

enrich-tracks: ## Enrich pieces of music with a local Claude, one per run: make enrich-tracks [count=1]
	scripts/enrich.sh track $(or $(count),1)

enrich-status: ## What is left to enrich
	docker compose exec api pnpm -s cli enrich:status

night: ## Enrich every kind in turn until a time (or none), Mac kept awake: make night [until=07:00|none]
	scripts/night.sh $(or $(until),07:00)

TEST_RUN = docker compose --progress quiet --profile test run --rm --build backend-test

test: ## Backend unit tests (in the container)
	$(TEST_RUN) pnpm test

test-int: ## Backend integration tests (real Postgres/Redis/S3)
	$(TEST_RUN) pnpm test:int

test-e2e: ## Backend end-to-end tests (GraphQL API + worker)
	$(TEST_RUN) pnpm test:e2e

test-all: ## All backend tests with coverage report (backend/coverage/report/index.html)
	$(TEST_RUN) pnpm test:all

obs: ## Start with OpenTelemetry → Grafana LGTM at https://grafana.<DOMAIN> (admin/admin)
	OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-lgtm:4318 docker compose --profile obs up -d --build

image: ## Build the production backend image (iskusstvo-backend:prod) and show its size
	docker build -f docker/backend/Dockerfile --target prod -t iskusstvo-backend:prod backend
	@docker image ls iskusstvo-backend:prod --format '{{.Repository}}:{{.Tag}}  {{.Size}}'
