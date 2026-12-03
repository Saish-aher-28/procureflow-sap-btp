#!/usr/bin/env bash
set -euo pipefail
if [[ $# -lt 1 || ! -f $1 || $1 != *.mtar ]]; then
  echo 'Usage: bash scripts/deploy.sh <archive.mtar> [private-config.mtaext]' >&2
  exit 2
fi
bash scripts/preflight.sh
if [[ $# -ge 2 ]]; then
  test -f "$2"
  cf deploy "$1" -e "$2"
else
  cf deploy "$1"
fi
