include .env
export

HOSTS := $(DOMAIN) api.$(DOMAIN) traefik.$(DOMAIN) mail.$(DOMAIN) s3.$(DOMAIN) s3-console.$(DOMAIN) grafana.$(DOMAIN)
CERTS := docker/traefik/certs

.PHONY: help scaffold certs hosts dev up down logs ps reset migrate import upload test test-int test-e2e test-all obs image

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

import: ## Queue image imports: make import url="https://…" (or file=urls.txt, add retry=1)
	docker compose exec api pnpm cli images:import \
		$(if $(retry),--retry-failed) $(if $(file),--file $(file)) $(url)

upload: ## Upload image files: make upload file=painting.jpg (several: file="a.jpg b.png")
	@test -n "$(file)" || { echo 'Usage: make upload file=painting.jpg' >&2; exit 2; }
	@for f in $(file); do \
		docker compose exec -T api pnpm --silent cli images:upload --name "$$(basename "$$f")" < "$$f" || exit $$?; \
	done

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
