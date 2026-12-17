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