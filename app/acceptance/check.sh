#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
npm ci --no-audit --no-fund --loglevel=error
npx --no-install tsc --noEmit -p acceptance/tsconfig.json
npx --no-install vitest run --config acceptance/vitest.config.ts
npm test
npm run build
