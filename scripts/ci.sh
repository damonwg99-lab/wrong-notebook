#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $(node -p 'process.versions.node.split(".")[0]') < 22 )); then
    echo "CI requires Node.js 22 or later." >&2
    exit 1
fi
export NEXT_TELEMETRY_DISABLED=1
export DATABASE_URL="${DATABASE_URL:-file:./ci.db}"
npm ci --no-audit --no-fund
npx --no-install prisma generate
npm run lint
npm test
bash -n scripts/ci.sh scripts/build-image.sh
sh -n docker-entrypoint.sh
for f in packaging/runtime/launcher.js packaging/desktop/main.js scripts/package/build.mjs scripts/run-e2e.mjs; do node --check "$f"; done
sh -n packaging/docker/docker-container.sh
npm run build
