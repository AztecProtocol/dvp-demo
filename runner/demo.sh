#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export HARDWARE_CONCURRENCY="${HARDWARE_CONCURRENCY:-8}"
export LOG_LEVEL="${LOG_LEVEL:-warn}"
mkdir -p .state
case "${1:-}" in
  prepare) exec ./prepare.sh ;;
  network)
    export PATH="$(dirname "$(command -v aztec)")/../internal-bin:$PATH"
    exec node network.mjs
    ;;
  *) echo 'Usage: demo.sh prepare|network' >&2; exit 2 ;;
esac
