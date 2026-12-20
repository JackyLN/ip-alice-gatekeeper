#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

umask 077
temp=$(mktemp -d)
project="gatekeeper-coolify-test-$(openssl rand -hex 4)"
compose=(docker compose --env-file "$temp/runtime.env" -p "$project" -f docker-compose.coolify.yml)
test_stack=("${compose[@]}" -f "$temp/web-test.yml")

cleanup() {
  "${test_stack[@]}" down --volumes >/dev/null
  rm -rf "$temp"
}
trap cleanup EXIT

node --input-type=module - "$temp" <<'JS'
import { createHash, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const root = process.argv[2]
const secret = () => randomBytes(24).toString('hex')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const actor = 'demo-analyst'
const password = secret()
const token = secret()
writeFileSync(root + '/runtime.env', [
  'SOURCE_COMMIT=' + '1'.repeat(40),
  'POSTGRES_PASSWORD=' + secret(),
  'REDIS_PASSWORD=' + secret(),
  'GATEKEEPER_SESSION_KEY=' + randomBytes(32).toString('hex'),
  'GATEKEEPER_WEB_ORIGIN=http://127.0.0.1',
  "GATEKEEPER_API_CREDENTIALS='" + JSON.stringify([{ actor, role: 'analyst', sha256: hash(token) }]) + "'",
  "GATEKEEPER_WEB_ACCOUNTS='" + JSON.stringify([{ actor, token, passwordSha256: hash(password) }]) + "'",
].join('\n'))
writeFileSync(root + '/test.env', 'export GATEKEEPER_DEMO_ACTOR=' + actor + '\nexport GATEKEEPER_DEMO_ACCESS_KEY=' + password + '\n')
writeFileSync(root + '/web-test.yml', "services:\n  web:\n    environment:\n      GATEKEEPER_WEB_ORIGIN: ''\n    ports:\n      - '127.0.0.1::3000'\n")
JS

"${compose[@]}" config --format json | node --input-type=module -e '
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const { services, volumes } = JSON.parse(readFileSync(0, "utf8"))
assert.deepEqual(Object.keys(volumes).sort(), ["postgres","redis"])
for (const service of Object.values(services)) {
  assert(!service.ports?.length)
  assert(!Object.entries(service.environment ?? {}).some(([key, value]) => key.endsWith("_API_KEY") && value))
}
assert.equal(services.api.environment.CLASSIFICATION_MODE, "mock")
assert.equal(services.worker.environment.CLASSIFICATION_MODE, "mock")
assert.equal(services.worker.environment.CLASSIFICATION_GROQ_CEILING_USD, "0")
'
CLASSIFICATION_MODE=live CLASSIFICATION_STRATEGY=groq-only \
  CLASSIFICATION_BUDGET_ID=ci-reviewer CLASSIFICATION_GROQ_CEILING_USD=0.10 \
  COOLIFY_REVIEWER_GROQ_API_KEY=ci-placeholder "${compose[@]}" config --format json | node --input-type=module -e '
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const { services, networks } = JSON.parse(readFileSync(0, "utf8"))
for (const [name, service] of Object.entries(services)) {
  assert(!service.ports?.length)
  assert.deepEqual(
    Object.keys(service.environment ?? {}).filter((key) => key.endsWith("_API_KEY")),
    name === "worker" ? ["GROQ_API_KEY"] : [],
  )
  assert.equal(Object.hasOwn(service.networks, "inference-egress"), name === "worker")
}
assert(!networks["inference-egress"].internal)
assert.equal(services.api.environment.CLASSIFICATION_MODE, "live")
assert.equal(services.worker.environment.CLASSIFICATION_MODE, "live")
assert.equal(services.worker.environment.CLASSIFICATION_STRATEGY, "groq-only")
assert.equal(services.worker.environment.CLASSIFICATION_GROQ_CEILING_USD, "0.10")
assert.equal(services.worker.environment.GROQ_API_KEY, "ci-placeholder")
'
source "$temp/test.env"
"${test_stack[@]}" up --build --detach --wait
export GATEKEEPER_DEMO_ORIGIN="http://$("${test_stack[@]}" port web 3000)"
node scripts/seed-coolify-demo.mjs
"${test_stack[@]}" restart postgres redis
"${test_stack[@]}" up --detach --wait
node scripts/seed-coolify-demo.mjs

node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = process.env.GATEKEEPER_DEMO_ORIGIN
const api = (route, init) => fetch(new URL(route, base), { ...init, signal: AbortSignal.timeout(5000) })
const health = await api('/api/health')
assert.equal(health.status, 200)
assert.deepEqual(await health.json(), { status: 'ready', revision: '1'.repeat(40) })
assert.equal((await api('/api/workspace/evaluation-reports')).status, 401)
const login = await api('/api/session', {
  method: 'POST',
  headers: { origin: base, 'content-type': 'application/json' },
  body: JSON.stringify({
    actor: process.env.GATEKEEPER_DEMO_ACTOR,
    password: process.env.GATEKEEPER_DEMO_ACCESS_KEY,
  }),
})
assert.equal(login.status, 200)
const cookie = login.headers.get('set-cookie').split(';', 1)[0]
const get = async (route) => {
  const response = await api('/api/workspace/' + route, { headers: { cookie } })
  assert.equal(response.status, 200)
  const body = await response.text()
  assert.doesNotMatch(body, /"(apiKey|OPENAI_API_KEY|GROQ_API_KEY|fraudulent|gold)"\s*:/u)
  assert(!body.includes(process.env.GATEKEEPER_DEMO_ACCESS_KEY))
  return JSON.parse(body)
}
const expected = JSON.parse(readFileSync('apps/api/src/evaluation-reports.json', 'utf8'))
assert.deepEqual(await get('evaluation-reports'), expected)
assert.equal((await get('dataset/summary')).postings, 2)
assert.equal((await get('execution')).execution.mode, 'mock')
assert.equal((await get('policies/recruitment-fraud/versions/active')).version, 'v1')
console.log('Coolify mock stack, persistent fixtures, authentication, release health and report parity passed.')
JS
