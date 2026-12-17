include .env
export

HOSTS := $(DOMAIN) api.$(DOMAIN) traefik.$(DOMAIN) mail.$(DOMAIN) s3.$(DOMAIN) s3-console.$(DOMAIN)
CERTS := docker/traefik/certs

.PHONY: help scaffold certs hosts dev up down logs ps reset

help: ## Show this help
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-8s\033[0m %s\n", $$1, $$2}'

scaffold: ## Create backend/ + frontend/ in a throwaway Node container
	docker run --rm -it -v "$(CURDIR)":/work -w /work -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
		node:24-alpine sh docker/scripts/scaffold.sh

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
