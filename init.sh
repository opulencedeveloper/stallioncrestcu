#!/usr/bin/env bash
# Starts Stallion Crest locally with one command: checks free disk, starts the
# MongoDB 8 single-node replica set in Docker (bound to 127.0.0.1), installs
# dependencies if needed, prints how to run the tests, then starts the app.
#
#   ./init.sh            start MongoDB and the dev server
#   ./init.sh --db-only  start MongoDB only
#   ./init.sh --prod     start MongoDB, build, and run the production server
#
# Never prints secrets or connection strings, and never reads .env files: it
# only checks that .env.local exists. Phase 1A added docker-compose.yml and
# the npm scripts it names.
set -euo pipefail

cd "$(dirname "$0")"

MODE="dev"
case "${1:-}" in
  --db-only) MODE="db" ;;
  --prod) MODE="prod" ;;
  "") ;;
  *) echo "Unknown option: $1 (use --db-only or --prod)"; exit 2 ;;
esac

WARN_FREE_GB=10
MIN_FREE_GB=5
MONGO_SERVICE="mongo"
REPLICA_SET="rs0"

say() { printf '\n==> %s\n' "$1"; }
fail() { printf '\nERROR: %s\n' "$1" >&2; exit 1; }

# 1. Free disk ---------------------------------------------------------------
say "Checking free disk"
free_kb=$(df -Pk . | awk 'NR==2 {print $4}')
free_gb=$((free_kb / 1024 / 1024))
echo "Free disk: ${free_gb} GB"
if [ "$free_gb" -lt "$MIN_FREE_GB" ]; then
  fail "Less than ${MIN_FREE_GB} GB free. Free some space before starting (Docker, Playwright and reports need room)."
elif [ "$free_gb" -lt "$WARN_FREE_GB" ]; then
  echo "Warning: less than ${WARN_FREE_GB} GB free. Long test runs may fail."
fi

# 2. Tools -------------------------------------------------------------------
say "Checking tools"
command -v node >/dev/null || fail "Node.js is not installed."
command -v npm >/dev/null || fail "npm is not installed."
command -v docker >/dev/null || fail "Docker is not installed."
docker info >/dev/null 2>&1 || fail "Docker is installed but not running. Start Docker Desktop and run ./init.sh again."
command -v gitleaks >/dev/null || echo "Warning: gitleaks is not installed; commits must not be made without it."
echo "node $(node --version), docker $(docker --version | awk '{print $3}' | tr -d ',')"

# The versioned pre-commit hook (SEC-013): gitleaks on the staged changes of
# every commit. Local config of this clone only.
if [ -d .git ] && [ -x .githooks/pre-commit ]; then
  git config --local core.hooksPath .githooks
  echo "Git hooks: this clone uses .githooks (gitleaks checks the staged changes before every commit)."
fi

# 3. Files the app needs -----------------------------------------------------
[ -f docker-compose.yml ] || fail "docker-compose.yml is missing (Phase 1 creates it)."
if [ ! -f .env.local ]; then
  fail "No .env.local found. Copy .env.example to .env.local and fill in the values (the owner sets them). This script does not read it."
fi

# 4. MongoDB replica set -----------------------------------------------------
say "Starting MongoDB 8 (single-node replica set, localhost only)"
docker compose up -d --quiet-pull "$MONGO_SERVICE" >/dev/null 2>&1 \
  || fail "Could not start MongoDB with Docker Compose. Run: docker compose up -d $MONGO_SERVICE (to see the error)"

echo -n "Waiting for MongoDB to accept connections"
for _ in $(seq 1 60); do
  if docker compose exec -T "$MONGO_SERVICE" mongosh --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1; then
    echo " ok"
    break
  fi
  echo -n "."
  sleep 1
done
docker compose exec -T "$MONGO_SERVICE" mongosh --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1 \
  || fail "MongoDB did not start. See: docker compose logs $MONGO_SERVICE"

# Initiates the replica set once; later runs find it already initiated.
rs_state=$(docker compose exec -T "$MONGO_SERVICE" mongosh --quiet --eval "
  try { rs.status().ok ? 'already initiated' : 'unknown' }
  catch (e) { rs.initiate({ _id: '$REPLICA_SET', members: [{ _id: 0, host: '127.0.0.1:27017' }] }).ok ? 'initiated' : 'failed' }
" 2>/dev/null | tail -1)
echo "Replica set $REPLICA_SET: $rs_state"
[ "$rs_state" = "failed" ] && fail "Replica set initiation failed. See: docker compose logs $MONGO_SERVICE"

echo -n "Waiting for a primary"
primary="false"
for _ in $(seq 1 30); do
  primary=$(docker compose exec -T "$MONGO_SERVICE" mongosh --quiet --eval 'db.hello().isWritablePrimary' 2>/dev/null | tail -1)
  if [ "$primary" = "true" ]; then
    echo " ok"
    break
  fi
  echo -n "."
  sleep 1
done
# Transactions need a primary: without one nothing in the app can write.
[ "$primary" = "true" ] || fail "No primary after 30 s, so MongoDB can't accept writes or transactions. See: docker compose logs $MONGO_SERVICE"

# 5. Dependencies ------------------------------------------------------------
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  say "Installing dependencies (npm ci)"
  npm ci
fi

# 6. How to test -------------------------------------------------------------
say "How to run the tests"
cat <<'EOF'
  npm run test             unit + API tests (Vitest, test database only)
  npm run test:e2e         Playwright e2e (walkthrough database only)
  npm run walkthrough      full phase walkthrough, production build, phone + desktop
  npm run ledger:verify    rebuild check (available from Phase 2)
  npm run jobs:run -- due  take transfers with other banks to their next step
  npm run jobs:watch       the same every minute, until you stop it
  npm run money:snapshot   snapshot of the seeded money in the dev database
Reports go to docs/qa/<timestamp>-phase-N/.
EOF

# 7. App ---------------------------------------------------------------------
case "$MODE" in
  db)
    say "MongoDB is running. App not started (--db-only)."
    ;;
  prod)
    say "Building and starting the production server on http://localhost:3000"
    npm run build
    exec npm run start
    ;;
  dev)
    say "Starting the dev server on http://localhost:3000"
    exec npm run dev
    ;;
esac
