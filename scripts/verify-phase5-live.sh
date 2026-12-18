#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${GATEKEEPER_APPROVED_LIVE_APP:-}" == '1' ]] || { echo 'Live application approval is required'; exit 1; }

live_dir=$(mktemp -d)
live_project="gatekeeper-phase5-$(openssl rand -hex 4)"
compose=(docker compose --env-file "$live_dir/compose.env" -p "$live_project" -f docker-compose.yml -f docker-compose.live.yml)
cleanup() {
  if [[ -f "$live_dir/compose.env" ]]; then "${compose[@]}" down --volumes >/dev/null 2>&1; fi
  rm -f "$live_dir/compose.env" "$live_dir/test.env"
  rmdir "$live_dir"
}
trap cleanup EXIT
umask 077
node --input-type=module - "$live_dir" "$live_project" <<'JS'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
const [directory, budget] = process.argv.slice(2)
const providerKey = parseEnv(readFileSync('.env', 'utf8')).OPENAI_API_KEY
if (!providerKey || !/^[a-zA-Z0-9_-]+$/.test(providerKey)) throw new Error('Configure the OpenAI key in .env')
const random = () => randomBytes(32).toString('hex')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const token = random()
const password = random()
writeFileSync(`${directory}/compose.env`, [
  `POSTGRES_PASSWORD=${random()}`, `REDIS_PASSWORD=${random()}`,
  'WEB_PORT=0', 'WEB_BIND_ADDRESS=127.0.0.1', 'GATEKEEPER_WEB_ORIGIN=',
  `GATEKEEPER_API_CREDENTIALS='${JSON.stringify([{ actor: 'publisher', role: 'publisher', sha256: hash(token) }])}'`,
  `GATEKEEPER_WEB_ACCOUNTS='${JSON.stringify([{ actor: 'publisher', token, passwordSha256: hash(password) }])}'`,
  `GATEKEEPER_SESSION_KEY=${random()}`, `CLASSIFICATION_BUDGET_ID=${budget}`,
  'CLASSIFICATION_MODE=live', 'CLASSIFICATION_STRATEGY=openai-only',
  'CLASSIFICATION_PROMPT=recruitment-labeling-2', 'OPENAI_REASONING_EFFORT=low',
  'CLASSIFICATION_OPENAI_CEILING_USD=0.65', 'CLASSIFICATION_GROQ_CEILING_USD=0',
  `OPENAI_API_KEY='${providerKey}'`, 'GROQ_API_KEY=',
].join('\n'))
writeFileSync(`${directory}/test.env`, `export GATEKEEPER_TEST_WEB_PUBLISHER='${password}'\n`)
JS

# Keep account and provider settings scoped to the disposable Compose project.
unset OPENAI_API_KEY GROQ_API_KEY CLASSIFICATION_BUDGET_ID CLASSIFICATION_OPENAI_CEILING_USD CLASSIFICATION_GROQ_CEILING_USD CLASSIFICATION_STRATEGY CLASSIFICATION_PROMPT OPENAI_REASONING_EFFORT WEB_PORT WEB_BIND_ADDRESS GATEKEEPER_WEB_ORIGIN GATEKEEPER_WEB_ACCOUNTS GATEKEEPER_API_CREDENTIALS GATEKEEPER_SESSION_KEY
source "$live_dir/test.env"
"${compose[@]}" up --build --detach --wait
export GATEKEEPER_TEST_WEB_URL="http://$("${compose[@]}" port web 3000)"
export GATEKEEPER_LIVE_ARTIFACTS="$PWD/evaluation/datasets/$live_project"
mkdir -m 700 "$GATEKEEPER_LIVE_ARTIFACTS"
printf 'Live artifacts: %s\n' "$GATEKEEPER_LIVE_ARTIFACTS"

for service in api web worker; do
  "${compose[@]}" exec -T "$service" node -e '
    const { existsSync } = require("node:fs")
    const worker = process.argv[1] === "worker"
    if (Boolean(process.env.OPENAI_API_KEY) !== worker || process.env.GROQ_API_KEY ||
        ["/repo/evaluation/datasets", "/repo/evaluation/fixed-evaluation-ids.json", "/app/evaluation/datasets"]
          .some(path => existsSync(path))) process.exit(1)
    console.log(process.argv[1] + ": provider and dataset isolation verified")
  ' "$service"
done

status=0
pnpm test:e2e tests/live-application.e2e.ts || status=$?

"${compose[@]}" exec -T postgres psql -XAt -U gatekeeper -d gatekeeper <<'SQL' > "$GATEKEEPER_LIVE_ARTIFACTS/ledger.json"
SELECT jsonb_build_object(
  'calls', count(*), 'reservedNano', COALESCE(sum("reservedNano"), 0),
  'byProvider', COALESCE(jsonb_agg(DISTINCT provider), '[]'),
  'reservations', COALESCE(jsonb_agg(jsonb_build_object(
    'tokens', tokens, 'background', background, 'startedAt', "startedAt",
    'releasedAt', "releasedAt", 'reservedNano', "reservedNano"
  ) ORDER BY "startedAt"), '[]')
) FROM "ProviderReservation";
SQL

# Exercise the real admission function with the existing budget fully reserved.
# This probe stops at admission and has no HTTP provider transport.
"${compose[@]}" exec -T worker node --input-type=module - <<'JS'
import assert from 'node:assert/strict'
import { createDatabase } from '/repo/packages/database/dist/index.js'
import { providerCatalog } from '/repo/packages/ai-harness/dist/index.js'
import { providerAdmission } from '/repo/apps/worker/dist/provider-admission.js'
const db = createDatabase(process.env.DATABASE_URL)
try {
  const budgetId = process.env.CLASSIFICATION_BUDGET_ID
  const where = { provider: 'openai', budgetId }
  const prior = await db.providerReservation.aggregate({ where, _count: true, _sum: { reservedNano: true } })
  assert(prior._count > 0)
  process.env.CLASSIFICATION_OPENAI_CEILING_USD = String(Number(prior._sum.reservedNano) / 1e9)
  const reserve = providerAdmission(db)({ openai: providerCatalog.openai.pricing }, false, 1000)
  await assert.rejects(reserve({
    provider: 'openai', inputTokenEstimate: 1000, maxOutputTokens: 1024,
    signal: AbortSignal.timeout(3000),
  }), { code: 'BUDGET_EXHAUSTED' })
  assert.equal(await db.providerReservation.count({ where }), prior._count)
  console.log('OpenAI budget exhaustion verified without dispatch or a new ledger row')
} finally { await db.$disconnect() }
JS

"${compose[@]}" logs --no-color api web worker | node --input-type=module -e '
import { readFileSync } from "node:fs"
import { parseEnv } from "node:util"
const logs = readFileSync(0, "utf8")
const key = parseEnv(readFileSync(".env", "utf8")).OPENAI_API_KEY
if (logs.includes(key) || /Cedarbridge Studio|Apply through the marketplace/i.test(logs)) process.exit(1)
console.log("Provider key and synthetic posting body absent from service logs")
'
exit "$status"
