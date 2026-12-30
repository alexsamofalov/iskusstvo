# Shared by enrich.sh and night.sh: one headless Claude run that enriches one item through the
# app's MCP server. Sourced, not run.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOMAIN="${DOMAIN:-$(grep -h '^DOMAIN=' "$ROOT/.env" 2>/dev/null | head -1 | cut -d= -f2)}"
DOMAIN="${DOMAIN:-iskusstvo.test}"
MCP_URL="${MCP_URL:-https://api.$DOMAIN/mcp}"

# The only tools a run gets: the enrichment tools (no shell, no files, no web).
# Every kind of item a run can enrich.
ENRICH_ALL_KINDS="artist painting novel poem track"
ENRICH_TOOLS="mcp__iskusstvo__enrichment_status,mcp__iskusstvo__skip_enrichment"
for k in $ENRICH_ALL_KINDS; do
  ENRICH_TOOLS="$ENRICH_TOOLS,mcp__iskusstvo__next_${k}_to_enrich,mcp__iskusstvo__save_${k}_enrichment"
done

# An artist's facts carry the whole style and profession vocabulary: let them come inline, not
# as a file the run has no tool to read.
export MAX_MCP_OUTPUT_TOKENS="${MAX_MCP_OUTPUT_TOKENS:-60000}"

# Claude Code runs on Node, which doesn't read the macOS keychain: trust mkcert's CA for the
# local https://api.<domain>.
if [ -z "${NODE_EXTRA_CA_CERTS:-}" ] && command -v mkcert >/dev/null; then
  export NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem"
fi

# A neutral working folder, so the run loads no project instructions, and the MCP config.
ENRICH_DIR="$(mktemp -d "${TMPDIR:-/tmp}/iskusstvo-enrich.XXXXXX")"
trap 'rm -rf "$ENRICH_DIR"' EXIT
printf '{"mcpServers":{"iskusstvo":{"type":"http","url":"%s"}}}\n' "$MCP_URL" >"$ENRICH_DIR/mcp.json"

# How Claude Code says a usage limit was hit: "You've hit your 5-hour limit · resets 1:40am
# (America/Los_Angeles) · out of usage credits", "usage limit reached"…
LIMIT_PATTERN="hit your .*limit|usage limit|limit reached|out of usage|usage credits|rate.limit"

# When a usage limit message says the limit resets, as epoch seconds; nothing when it doesn't say.
# A 5-hour limit names a time ("resets 1:40am (America/Los_Angeles)"), a weekly one a day too
# ("resets Dec 24 at 1am (America/Los_Angeles)").
limit_reset_epoch() {
  local when day zone at
  when="$(printf '%s' "$1" | grep -oiE 'resets ([A-Z][a-z]{2} [0-9]{1,2} at )?[0-9]{1,2}(:[0-9]{2})? ?[ap]m' | head -1 | sed -E 's/resets //I')"
  [ -n "$when" ] || return 0
  zone="$(printf '%s' "$1" | grep -oE '\([A-Za-z_]+/[A-Za-z_/]+\)' | head -1 | tr -d '()')"
  day="$(printf '%s' "$when" | grep -oE '^[A-Z][a-z]{2} [0-9]{1,2}')"
  when="$(printf '%s' "${when##* }" | tr -d ' ' | tr 'a-z' 'A-Z')"
  case "$when" in *:*) ;; *) when="${when%??}:00${when: -2}" ;; esac
  if [ -n "$day" ]; then
    at="$(TZ="${zone:-$TZ}" date -j -f '%Y %b %d %I:%M%p' "$(date +%Y) $day $when" +%s 2>/dev/null)" || return 0
    # "Jan 2" seen in late December is next year.
    [ "$at" -le "$(date +%s)" ] && at="$(TZ="${zone:-$TZ}" date -j -f '%Y %b %d %I:%M%p' "$(($(date +%Y) + 1)) $day $when" +%s)"
  else
    at="$(TZ="${zone:-$TZ}" date -j -f '%Y-%m-%d %I:%M%p' "$(TZ="${zone:-$TZ}" date +%F) $when" +%s 2>/dev/null)" || return 0
    [ "$at" -le "$(date +%s)" ] && at=$((at + 86400))
  fi
  echo "$at"
}

# The instructions of a kind (artist, painting, novel, poem, track), from the app.
enrich_prompt() {
  (cd "$ROOT" && docker compose exec -T api pnpm -s cli enrich:prompt "$1" 2>/dev/null)
}

# The model for a kind: ENRICH_MODEL_<kind> (ENRICH_MODEL_painting=haiku), else ENRICH_MODEL, else
# Claude Code's default.
enrich_model() {
  local var="ENRICH_MODEL_$1"
  printf '%s' "${!var:-${ENRICH_MODEL:-}}"
}

# One run with a prompt, for a kind. Prints Claude's last line. Returns:
#   0 enriched or skipped an item; 3 nothing left; 4 a usage limit; 1 anything else.
enrich_once() {
  local prompt="$1" model out code=0
  model="$(enrich_model "${2:-}")"
  out="$(cd "$ENRICH_DIR" && claude -p "$prompt" \
    --mcp-config "$ENRICH_DIR/mcp.json" --strict-mcp-config \
    --tools "" --allowedTools "$ENRICH_TOOLS" \
    --no-session-persistence --output-format text \
    ${model:+--model "$model"} 2>&1)" || code=$?
  printf '%s\n' "$out" | grep -v '^\s*$' | tail -1
  if printf '%s' "$out" | grep -qiE "$LIMIT_PATTERN"; then
    return 4
  fi
  # Only a last line of NOTHING_LEFT: a run that failed may mention the word in passing.
  if printf '%s\n' "$out" | grep -v '^\s*$' | tail -1 | grep -qE '^"?NOTHING_LEFT'; then return 3; fi
  if [ "$code" -eq 0 ] && printf '%s' "$out" | grep -qE '^(ENRICHED|SKIPPED) '; then return 0; fi
  return 1
}
