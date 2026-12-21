#!/usr/bin/env bash
# Enriches painters or paintings with a local Claude, one item per run:
#   scripts/enrich.sh painter|painting [count]
# Needs the dev stack up (MCP_ENABLED=true on the api) and Claude Code signed in.
set -uo pipefail
. "$(dirname "$0")/enrich-lib.sh"

kind="${1:-}"
count="${2:-1}"
case "$kind" in painter | painting) ;; *)
  echo "Usage: $0 painter|painting [count]" >&2
  exit 2
  ;;
esac

prompt="$(enrich_prompt "$kind")" || { echo "Could not read the prompt: is the stack up?" >&2; exit 1; }
for ((i = 1; i <= count; i++)); do
  enrich_once "$prompt"
  case $? in
  3) echo "Nothing left to enrich."; exit 0 ;;
  4)
    echo "Usage limit reached: try again later." >&2
    exit 4
    ;;
  1) echo "Run $i failed (see the line above)." >&2 ;;
  esac
done
