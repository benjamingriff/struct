#!/usr/bin/env bash
# Run a command against a fresh local database. Never use a configured database URL.
set -euo pipefail
password=$(openssl rand -hex 24)
db=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" postgres:17-alpine)
trap 'docker rm -f "$db" >/dev/null' EXIT
for attempt in {1..60}; do
  if docker exec "$db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 0.5
done
address=$(docker port "$db" 5432/tcp)
export PLANNER_DATABASE_URL="postgres://postgres:$password@$address/postgres"
# Apply migrations with the same runner as a deploy, then the local fixtures.
DATABASE_URL="$PLANNER_DATABASE_URL" node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON server/main.ts migrate
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres < server/seed.sql
"$@"
