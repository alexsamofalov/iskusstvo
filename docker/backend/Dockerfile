# syntax=docker/dockerfile:1
# Build context: ./backend  (see compose.yaml)
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

# ---- deps: re-runs only when manifests/lockfile change ----
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---- dev: source is synced by `docker compose watch` ----
FROM deps AS dev
COPY . .
EXPOSE 3000
CMD ["pnpm", "start:dev"]

# ---- build: compile, then drop dev dependencies ----
FROM deps AS build
COPY . .
RUN pnpm build && pnpm prune --prod --ignore-scripts

# ---- prod: compiled JS + production node_modules only, non-root ----
# Same Alpine base as the build, so sharp's prebuilt musl binaries match.
FROM node:${NODE_VERSION}-alpine AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
EXPOSE 3000
# API by default. Worker:  node --import ./dist/otel.js dist/worker.js
# Migrations (k8s Job):    node dist/db/migrate.js
CMD ["node", "--import", "./dist/otel.js", "dist/main.js"]
