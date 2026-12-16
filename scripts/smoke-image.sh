#!/usr/bin/env bash
# Build the API image and run it against a disposable Postgres on a private Docker network:
# migrations twice, health, auth, a save, an import, MCP OAuth discovery and a tool call, then a graceful
# stop and restart that keeps the save.
# Uses a throwaway signing key from server/fixtures.ts, never Clerk or a configured database.
set -euo pipefail
cd "$(dirname "$0")/.."

tag=struct-api:smoke
id=struct-smoke-$(openssl rand -hex 4)
password=$(openssl rand -hex 24)
cleanup() {
  docker rm -f "$id-api" "$id-db" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
}
trap cleanup EXIT
fail() { echo "smoke-image: $1" >&2; exit 1; }

docker build -q -t "$tag" . >/dev/null
docker run --rm "$tag" sh -c '! find . -path ./node_modules -prune -o \( -name "*.test.ts" -o -name fixtures.ts -o -name seed.sql -o -name local.ts \) -print | grep -q .' \
  || fail 'image contains tests, fixtures or seeds'

docker network create "$id" >/dev/null
docker run -d --name "$id-db" --network "$id" -e POSTGRES_PASSWORD="$password" postgres:18-alpine >/dev/null
for attempt in {1..60}; do
  if docker exec "$id-db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 0.5
done
database="postgres://postgres:$password@$id-db:5432/postgres"

# The same command as Railway's pre-deploy step.
migrate() { docker run --rm --network "$id" -e DATABASE_URL="$database" "$tag" node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON server/main.ts migrate; }
[[ $(migrate) == 'Applied '* ]] || fail 'first migration run'
[[ $(migrate) == 'Schema up to date' ]] || fail 'second migration run'

# One disposable issuer: its public key goes to the container, its token to curl.
mapfile -t session < <(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --input-type=module -e "
  import { testSessions } from './server/fixtures.ts';
  const s = testSessions();
  console.log(s.auth.publishableKey);
  console.log(Buffer.from(s.auth.jwtKey).toString('base64'));
  console.log(s.token('user_smoke'));
  console.log(s.oauth('user_smoke', 'https://api.example/mcp'));")
docker run -d --name "$id-api" --network "$id" -p 127.0.0.1::8080 \
  -e DATABASE_URL="$database" \
  -e CLERK_PUBLISHABLE_KEY="${session[0]}" \
  -e CLERK_SECRET_KEY=sk_test_smoke \
  -e CLERK_JWT_KEY="$(base64 -d <<<"${session[1]}")" \
  -e PUBLIC_URL=https://api.example \
  "$tag" >/dev/null
url="http://$(docker port "$id-api" 8080/tcp)"

healthy() {
  for attempt in {1..40}; do
    if curl -fsS "$url/health" >/dev/null 2>&1; then return 0; fi
    sleep 0.25
  done
  docker logs "$id-api" >&2
  fail 'health check never passed'
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
auth=(-H "Authorization: Bearer ${session[2]}")

healthy
[[ $(status "$url/days/2026-12-01") == 401 ]] || fail 'unauthenticated request was not rejected'
[[ $(status "${auth[@]}" -X PUT -H 'Content-Type: application/json' \
  -d '{"date":"2026-12-01","revision":0,"wake":420,"bed":1380,"blocks":[]}' "$url/days") == 200 ]] || fail 'save failed'
# Importing device days copies new dates and skips the one just saved.
[[ $(status -X POST -H 'Content-Type: application/json' -d '{}' "$url/import") == 401 ]] || fail 'unauthenticated import was not rejected'
[[ $(curl -fsS "${auth[@]}" -X POST -H 'Content-Type: application/json' \
  -d '{"preferences":null,"chunks":[],"days":[{"date":"2026-12-01","revision":0,"wake":420,"bed":1380,"blocks":[]},{"date":"2026-12-02","revision":0,"wake":420,"bed":1380,"blocks":[]}]}' \
  "$url/import") == *'"days":{"copied":["2026-12-02"],"skipped":["2026-12-01"]}'* ]] || fail 'import did not copy and skip as expected'

# MCP: a bare challenge pointing at discovery, the metadata, then a tool call as the same user.
challenge=$(curl -s -o /dev/null -w '%{http_code} %header{www-authenticate}' -X POST "$url/mcp")
[[ $challenge == '401 Bearer scope="profile", resource_metadata="https://api.example/.well-known/oauth-protected-resource/mcp"' ]] \
  || fail "unexpected MCP challenge: $challenge"
[[ $(curl -fsS "$url/.well-known/oauth-protected-resource/mcp") == *'"resource":"https://api.example/mcp"'* ]] || fail 'MCP discovery'
[[ $(curl -fsS -H "Authorization: Bearer ${session[3]}" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_day","arguments":{"date":"2026-12-01"}}}' \
  "$url/mcp") == *'"revision":1'* ]] || fail 'MCP tool call did not see the saved day'

docker stop "$id-api" >/dev/null
[[ $(docker inspect -f '{{.State.ExitCode}}' "$id-api") == 0 ]] || fail 'SIGTERM did not shut down cleanly'
docker start "$id-api" >/dev/null
url="http://$(docker port "$id-api" 8080/tcp)"
healthy
[[ $(curl -fsS "${auth[@]}" "$url/days/2026-12-01") == *'"revision":1'* ]] || fail 'save did not survive a restart'
echo 'smoke-image: ok'
