#!/usr/bin/env bash
# Enriches through the night: every kind in turn (artists, paintings, novels, poems, music), one
# item per Claude run, with a pause between runs so usage limits aren't hit, until a time or until
# nothing is left.
#   scripts/night.sh [until=07:00 | until=none]
# ENRICH_KINDS the kinds to take in turn ("artist painting novel poem track"); ENRICH_INTERVAL
# seconds between runs (20); ENRICH_BACKOFF seconds to wait after a usage limit (1800, doubling up
# to 4 h); ENRICH_MODEL, or ENRICH_MODEL_<kind>, to pick a model. Log: logs/night-<date>.log.
set -uo pipefail

# Keep the Mac awake (not the display) while it runs.
if [ -z "${ENRICH_AWAKE:-}" ] && command -v caffeinate >/dev/null; then
  ENRICH_AWAKE=1 exec caffeinate -i "$0" "$@"
fi
. "$(dirname "$0")/enrich-lib.sh"

until_time="${1:-07:00}"
until_time="${until_time#until=}"
interval="${ENRICH_INTERVAL:-20}"
backoff="${ENRICH_BACKOFF:-1800}"

# The stop time: today at HH:MM, or tomorrow if that has passed; "none" runs until nothing is left.
now=$(date +%s)
if [ "$until_time" = none ]; then
  end=$((now + 100 * 365 * 86400))
else
  end=$(date -j -f "%Y-%m-%d %H:%M" "$(date +%F) $until_time" +%s 2>/dev/null) || {
    echo "Bad time \"$until_time\": use HH:MM or none" >&2
    exit 2
  }
  [ "$end" -le "$now" ] && end=$((end + 86400))
fi

mkdir -p "$ROOT/logs"
log="$ROOT/logs/night-$(date +%F).log"
say() { printf '%s %s\n' "$(date '+%H:%M:%S')" "$*" | tee -a "$log"; }

# Bash 3.2 (macOS) has no maps: one variable per kind (prompt_artist…).
kinds=(${ENRICH_KINDS:-$ENRICH_ALL_KINDS})
for k in "${kinds[@]}"; do
  case " $ENRICH_ALL_KINDS " in *" $k "*) ;; *) say "Unknown kind \"$k\""; exit 2 ;; esac
  p="$(enrich_prompt "$k")" && [ -n "$p" ] || {
    say "Could not read the prompts: is the stack up?"
    exit 1
  }
  eval "prompt_$k=\$p"
done
wait_s=$backoff
if [ "$until_time" = none ]; then until_text="nothing is left"; else until_text="$(date -r "$end" '+%a %H:%M')"; fi
say "Enriching ${kinds[*]} until $until_text, a run every ${interval}s. Log: $log"

turn=0
while [ "${#kinds[@]}" -gt 0 ] && [ "$(date +%s)" -lt "$end" ]; do
  kind="${kinds[$((turn % ${#kinds[@]}))]}"
  eval "prompt=\$prompt_$kind"
  line="$(enrich_once "$prompt" "$kind")"
  result=$?
  case $result in
  0) say "$kind: $line"; wait_s=$backoff; turn=$((turn + 1)) ;;
  3)
    say "$kind: nothing left"
    kinds=("${kinds[@]/$kind/}")
    kinds=($(printf '%s\n' "${kinds[@]}" | grep -v '^$'))
    ;;
  4)
    # Until the reset the message names (plus a minute), else a back-off that doubles.
    reset="$(limit_reset_epoch "$line")"
    if [ -n "$reset" ]; then
      pause=$((reset - $(date +%s) + 60))
    else
      pause=$wait_s
      wait_s=$((wait_s * 2 > 14400 ? 14400 : wait_s * 2))
    fi
    if [ $(($(date +%s) + pause)) -ge "$end" ]; then
      say "usage limit until after $until_time: stopping ($line)"
      break
    fi
    if [ "$pause" -ge 120 ]; then wait_text="$((pause / 60)) min"; else wait_text="${pause}s"; fi
    say "usage limit: waiting $wait_text ($line)"
    sleep "$pause"
    continue
    ;;
  *) say "$kind: run failed: $line"; turn=$((turn + 1)) ;;
  esac
  sleep "$interval"
done
say "Done. $(cd "$ROOT" && docker compose exec -T api pnpm -s cli enrich:status 2>/dev/null | tr -d '\n ')"
