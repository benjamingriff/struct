#!/usr/bin/env bash
# Struct staging on Railway. See docs/deploy.md.
#   scripts/staging.sh configure  apply the api service settings and variables (safe to re-run)
#   scripts/staging.sh deploy     deploy the checked-out origin/main commit, then smoke-test it
# Needs the Railway and Clerk CLIs signed in as Ben. Secret values never reach the terminal,
# the command line or the repository.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=033ca58e-f27d-47a1-826e-5b3661802a44 # Railway project "struct"
ENVIRONMENT=staging
ENVIRONMENT_ID=5e624b69-eec5-4801-997f-7ff2a19477fc
SERVICE=api
SERVICE_ID=c697c3ca-9f0f-456e-841d-fae24021f0f0
CLERK_APP=app_3NYBsg810Ut7dXE3hczooRVBU7A # Clerk application "struct", development instance
PUBLIC_URL=https://api-staging-df1afbac.up.railway.app

railway() { mise exec node@24.18.0 -- railway "$@"; }
clerk() { mise exec node@24.18.0 -- clerk "$@"; }
node() { mise exec node@24.18.0 -- node "$@"; }
fail() { echo "staging: $1" >&2; exit 1; }
target=(--project "$PROJECT" --environment "$ENVIRONMENT")
secrets=''
trap 'rm -rf "$secrets"' EXIT

configure() {
  # Build from the Dockerfile (setting its path selects the Docker builder) in EU West, migrate before each deploy, switch traffic once healthy.
  # `railway environment edit --service-config` reports no changes for these, so use the API.
  local settings='{
    "dockerfilePath": "Dockerfile",
    "preDeployCommand": ["node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON server/main.ts migrate"],
    "preDeployTimeoutSeconds": 300,
    "healthcheckPath": "/health",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 5,
    "drainingSeconds": 30,
    "multiRegionConfig": { "europe-west4-drams3a": { "numReplicas": 1 } }
  }'
  railway api 'mutation($service: String!, $environment: String!, $input: ServiceInstanceUpdateInput!) {
      serviceInstanceUpdate(serviceId: $service, environmentId: $environment, input: $input)
    }' --raw-var service="$SERVICE_ID" --raw-var environment="$ENVIRONMENT_ID" --var "input=$settings" --compact >/dev/null

  local plain=(PORT=8080 "PUBLIC_URL=$PUBLIC_URL" 'DATABASE_URL=${{Postgres.DATABASE_URL}}')
  railway variable set "${target[@]}" --service "$SERVICE" "${plain[@]}" --skip-deploys --json >/dev/null

  # Clerk keys go from a private temporary file straight to Railway over stdin.
  secrets=$(mktemp -d)
  chmod 700 "$secrets"
  local dir=$secrets
  (cd "$dir" && clerk env pull --app "$CLERK_APP" --instance dev --file "$dir/clerk.env" >/dev/null 2>&1) \
    || fail 'clerk env pull failed. Run clerk auth login, then retry.'
  node --input-type=module - "$dir/clerk.env" "$dir" <<'EOF' || fail 'could not derive Clerk settings'
    import { createPublicKey } from 'node:crypto';
    import { readFileSync, writeFileSync } from 'node:fs';
    const [file, dir] = process.argv.slice(2);
    const env = Object.fromEntries(readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => {
      const [name, value] = line.split(/=(.*)/s, 2);
      return [name, value.replace(/^"(.*)"$/, '$1')];
    }));
    const pk = env.CLERK_PUBLISHABLE_KEY, sk = env.CLERK_SECRET_KEY;
    if (!/^pk_test_/.test(pk ?? '') || !/^sk_test_/.test(sk ?? '')) throw new Error('Expected development keys');
    // The issuer is the Frontend API in the publishable key; its JWKS holds the signing key.
    const host = Buffer.from(pk.slice('pk_test_'.length), 'base64').toString().replace(/\$$/, '');
    const { keys } = await (await fetch(`https://${host}/.well-known/jwks.json`)).json();
    if (keys.length !== 1 || keys[0].kty !== 'RSA') throw new Error('Expected one RSA signing key');
    const pem = createPublicKey({ key: keys[0], format: 'jwk' }).export({ type: 'spki', format: 'pem' });
    for (const [name, value] of [['CLERK_PUBLISHABLE_KEY', pk], ['CLERK_SECRET_KEY', sk], ['CLERK_JWT_KEY', pem]]) {
      writeFileSync(`${dir}/${name}`, value, { mode: 0o600 });
    }
    console.log('Clerk issuer https://' + host);
EOF
  for name in CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY CLERK_JWT_KEY; do
    railway variable set "${target[@]}" --service "$SERVICE" "$name" --stdin --skip-deploys --json <"$dir/$name" >/dev/null
  done
  echo "Configured $SERVICE in $ENVIRONMENT. Deploy with scripts/staging.sh deploy."
}

deploy() {
  git fetch -q origin main
  [[ -z $(git status --porcelain) ]] || fail 'commit or remove local changes first'
  local sha
  sha=$(git rev-parse HEAD)
  [[ $sha == $(git rev-parse origin/main) ]] || fail 'check out origin/main first: only merged main deploys'

  railway up "${target[@]}" --service "$SERVICE" --ci --message "main $sha"
  local deployment status
  for attempt in {1..120}; do
    deployment=$(railway deployment list "${target[@]}" --service "$SERVICE" --limit 1 --json)
    status=$(node -e 'const [d] = JSON.parse(process.argv[1]); console.log(d?.status ?? "")' "$deployment")
    case $status in
      SUCCESS) break ;;
      FAILED | CRASHED | REMOVED) fail "deployment $status. Inspect with: railway logs --deployment" ;;
    esac
    sleep 5
  done
  [[ $status == SUCCESS ]] || fail 'deployment did not finish in time'

  [[ $(curl -fsS "$PUBLIC_URL/health") == '{"ok":true}' ]] || fail 'health check failed'
  [[ $(curl -s -o /dev/null -w '%{http_code}' "$PUBLIC_URL/days/2026-12-01") == 401 ]] || fail 'unauthenticated request was not rejected'
  [[ $(curl -s -o /dev/null -w '%{http_code}' -X POST "$PUBLIC_URL/import") == 401 ]] || fail 'unauthenticated import was not rejected'
  local challenge
  challenge=$(curl -s -o /dev/null -w '%{http_code} %header{www-authenticate}' -X POST "$PUBLIC_URL/mcp")
  [[ $challenge == "401 Bearer scope=\"profile\", resource_metadata=\"$PUBLIC_URL/.well-known/oauth-protected-resource/mcp\"" ]] \
    || fail "unexpected MCP challenge: $challenge"
  [[ $(curl -fsS "$PUBLIC_URL/.well-known/oauth-protected-resource/mcp") == *"\"resource\":\"$PUBLIC_URL/mcp\""* ]] || fail 'MCP discovery'
  echo "Deployed $sha to $PUBLIC_URL"
}

case ${1:-} in
  configure) configure ;;
  deploy) deploy ;;
  *) fail 'usage: scripts/staging.sh configure|deploy' ;;
esac
