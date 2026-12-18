#!/bin/sh
# Scaffolds backend/ (NestJS) and/or frontend/ (Next.js) as standalone pnpm projects.
# Runs inside a throwaway Node container — no Node/pnpm needed on the host.
#
#   make scaffold                 # both
#   make scaffold apps=backend    # only one
#
# What it guarantees:
#   - each app has its own pnpm-workspace.yaml with minimumReleaseAge (supply-chain guard)
#   - the FIRST lockfile is already resolved under that rule (--lockfile-only, no node_modules on host)
#   - pnpm version pinned via the "packageManager" field (used by corepack in the Dockerfiles)
set -eu

MIN_AGE=1440 # minutes: only install versions published >= 24h ago
APPS="${*:-backend frontend}"

for d in $APPS; do
  case "$d" in
    backend | frontend) ;;
    *) echo "✗ unknown app: $d (expected backend and/or frontend)"; exit 1 ;;
  esac
  if [ -e "$d" ]; then
    echo "✗ $d/ already exists — remove it first"
    exit 1
  fi
done

corepack enable
corepack install -g pnpm@latest >/dev/null
PNPM_VERSION="$(pnpm -v)"
echo "→ pnpm $PNPM_VERSION"

# Apply the guard to the scaffolders' own installs as well.
pnpm config set minimum-release-age "$MIN_AGE" --global

ensure_min_release_age() {
  f="$1/pnpm-workspace.yaml"
  if [ -f "$f" ] && grep -q '^minimumReleaseAge:' "$f"; then
    sed -i "s/^minimumReleaseAge:.*/minimumReleaseAge: $MIN_AGE/" "$f"
  else
    [ -s "$f" ] && echo >>"$f"
    {
      echo "# Supply-chain guard: never install versions published less than 24h ago."
      echo "minimumReleaseAge: $MIN_AGE"
    } >>"$f"
  fi
}

finalize() {
  app="$1"
  ensure_min_release_age "$app"
  rm -f "$app/pnpm-lock.yaml" "$app/package-lock.json"
  (
    cd "$app"
    npm pkg set packageManager="pnpm@$PNPM_VERSION"
    pnpm install --lockfile-only # resolve under minimumReleaseAge, no node_modules
  )
  echo "✓ $app ready"
}

scaffold_backend() {
  echo "→ backend (NestJS)"
  pnpm dlx @nestjs/cli@latest new backend \
    --package-manager pnpm --skip-git --skip-install
  finalize backend
}

scaffold_frontend() {
  echo "→ frontend (Next.js)"
  pnpm create next-app@latest frontend \
    --yes --src-dir --use-pnpm --skip-install --disable-git
  finalize frontend

  # Let Next's dev server accept requests from our local domain (HMR, server actions).
  cfg=frontend/next.config.ts
  if grep -q '/\* config options here \*/' "$cfg"; then
    sed -i 's#/\* config options here \*/#allowedDevOrigins: ["iskusstvo.test", "*.iskusstvo.test"],#' "$cfg"
    echo "✓ allowedDevOrigins added to $cfg"
  else
    echo "! add allowedDevOrigins: [\"iskusstvo.test\", \"*.iskusstvo.test\"] to $cfg manually"
  fi
}

for d in $APPS; do
  "scaffold_$d"
done

cat <<EOF

Done ($APPS). Next, for each app:
  (cd <app> && pnpm install && pnpm approve-builds)   # host node_modules for the IDE
  make dev
EOF
