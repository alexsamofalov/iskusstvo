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

# ---- prod stages: lesson 6 ----
