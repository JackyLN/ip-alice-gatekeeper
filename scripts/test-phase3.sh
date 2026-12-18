#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

test_dir=$(mktemp -d)
test_project="gatekeeper-phase3-$(openssl rand -hex 4)"
export GATEKEEPER_TEST_COMPOSE_ENV="$test_dir/compose.env"
export GATEKEEPER_TEST_COMPOSE_PROJECT="$test_project"
compose=(docker compose --env-file "$GATEKEEPER_TEST_COMPOSE_ENV" -p "$test_project" -f docker-compose.yml -f tests/compose.integration.yml)

cleanup() {
  "${compose[@]}" down --volumes >/dev/null
  rm -rf "$test_dir"
}
trap cleanup EXIT
umask 077
node --input-type=module - "$test_dir" <<'JS'
import { createHash, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const output = process.argv[2]
const secret = () => randomBytes(24).toString('hex')
const roles = ['reader', 'analyst', 'editor', 'publisher']
const tokens = roles.map(() => secret())
const passwords = roles.map(() => secret())
const credentials = roles.map((role, index) => ({
  role, actor: role, sha256: createHash('sha256').update(tokens[index]).digest('hex'),
}))
const accounts = roles.map((actor, index) => ({
  actor, token: tokens[index],
  passwordSha256: createHash('sha256').update(passwords[index]).digest('hex'),
}))
writeFileSync(`${output}/compose.env`, [
  `POSTGRES_PASSWORD=${secret()}`,
  `REDIS_PASSWORD=${secret()}`,
  'WEB_PORT=0',
  `GATEKEEPER_API_CREDENTIALS='${JSON.stringify(credentials)}'`,
  `GATEKEEPER_WEB_ACCOUNTS='${JSON.stringify(accounts)}'`,
  `GATEKEEPER_SESSION_KEY=${randomBytes(32).toString('hex')}`,
].join('\n'))
writeFileSync(`${output}/test.env`, roles.map(
  (role, index) => `export GATEKEEPER_TEST_${role.toUpperCase()}=${tokens[index]}\nexport GATEKEEPER_TEST_WEB_${role.toUpperCase()}=${passwords[index]}`,
).join('\n'))
JS
source "$test_dir/test.env"
"${compose[@]}" up --build --detach --wait
export GATEKEEPER_TEST_API_URL="http://$("${compose[@]}" port api 3001)"
export GATEKEEPER_TEST_WEB_URL="http://$("${compose[@]}" port web 3000)"

if [[ "${1:-}" == "--analyst-only" ]]; then
  pnpm test:e2e tests/analyst.e2e.ts
  exit
fi

# The backend tests publish v2. Verify the unmodified v1 seed and status page first.
pnpm test:integration tests/foundation.integration.test.ts
"${compose[@]}" exec -T postgres psql -U gatekeeper -d gatekeeper < tests/database.integration.sql
pnpm test:e2e tests/status.e2e.ts
pnpm test:integration tests/backend.integration.test.ts

# Repeat through the CLI and restart the database and queue with named volumes.
GATEKEEPER_API_URL="$GATEKEEPER_TEST_API_URL" GATEKEEPER_PUBLISHER_TOKEN="$GATEKEEPER_TEST_PUBLISHER" \
  GATEKEEPER_DEMO_POLICY_VERSION=v2-demo pnpm demo:policy
"${compose[@]}" restart postgres redis
"${compose[@]}" up --detach --wait
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
const base = process.env.GATEKEEPER_TEST_API_URL
const headers = { authorization: `Bearer ${process.env.GATEKEEPER_TEST_PUBLISHER}` }
const api = async (path) => {
  const response = await fetch(new URL(path, base), { headers, signal: AbortSignal.timeout(5000) })
  assert.equal(response.status, 200)
  return response.json()
}
assert.equal((await api('/ready')).status, 'ready')
assert.equal((await api('/v1/policies/recruitment-fraud/versions/active')).version, 'v2-demo')
assert((await api('/v1/operations')).jobs.some(({ status, _count }) => status === 'SUCCEEDED' && _count >= 1))
console.log('PostgreSQL and Redis restart verification passed')
JS

pnpm test:e2e tests/analyst.e2e.ts
