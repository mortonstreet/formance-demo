#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
TMP="$ROOT/.formance-local"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required."
  exit 1
fi

if [ ! -d "$TMP/ledger" ]; then
  mkdir -p "$TMP"
  git clone --depth 1 https://github.com/formancehq/ledger.git "$TMP/ledger"
fi

cd "$TMP/ledger"
docker compose -f examples/standalone/docker-compose.yml up -d

echo
echo "Formance local stack should now be available."
echo "Ledger API: http://localhost:8080"
echo "Console:    http://localhost:3000"
echo
echo "The backend adapter expects:"
echo "FORMANCE_ENABLED=true"
echo "FORMANCE_BASE_URL=http://localhost:8080"
echo "FORMANCE_LEDGER=demo"
echo
echo "Create the demo ledger if needed:"
echo "curl -X POST http://localhost:8080/api/ledger/v2/demo"
