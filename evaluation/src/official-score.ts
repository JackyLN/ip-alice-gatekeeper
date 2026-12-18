import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { loadFixedIds, sha256, source } from './dataset.js'
import { verifyJournal } from './evaluation-journal.js'

const labels = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
const fraction = (n: number, d: number) => (d ? n / d : null)
const percentile = (values: number[], proportion: number) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * proportion) - 1] ??
  null

async function main() {
  const [path, freezePath, csvPath, budget, extra] = process.argv.slice(2)
  if (
    !path ||
    !freezePath ||
    !csvPath ||
    !budget?.startsWith('--approved-usd=') ||
    extra
  )
    throw new Error('Specify the private output journal, freeze and CSV')
  const bytes = await readFile(freezePath)
  const digest = sha256(bytes)
  if (process.env.GATEKEEPER_OFFICIAL_APPROVED !== digest)
    throw new Error('Official scoring requires the approved freeze')
  const approved = JSON.parse(bytes.toString('utf8'))
  if (
    approved.status !== 'final' ||
    approved.dataset?.csvSha256 !== source.checksum ||
    approved.dataset?.canonicalIdsSha256 !== source.fixedIdChecksum
  )
    throw new Error('Invalid official freeze')
  const scorerSource = sha256(
    await readFile(new URL('../src/official-score.ts', import.meta.url)),
  )
  const scorerBuild = sha256(await readFile(new URL(import.meta.url)))
  if (
    approved.sourceHashes?.['evaluation/src/official-score.ts'] !==
      scorerSource ||
    approved.buildHashes?.['evaluation/dist/official-score.js'] !== scorerBuild
  )
    throw new Error('Official scorer drift')
  const ceilingUsd = Number(budget.slice('--approved-usd='.length))
  if (!Number.isFinite(ceilingUsd) || ceilingUsd <= 0)
    throw new Error('Invalid approved budget')
  const allowed = await loadFixedIds()
  const state = verifyJournal(
    await readFile(path, 'utf8'),
    { digest, approved, ceilingUsd },
    allowed,
  )
  if (state.completed.size + state.pending.size !== allowed.size)
    throw new Error(
      'Official journal still has unstarted items. Finish or formally close inference before accessing gold.',
    )
  const csv = await readFile(csvPath)
  if (sha256(csv) !== source.checksum)
    throw new Error('CSV fingerprint mismatch')
  const rows = parse(new TextDecoder('utf-8', { fatal: true }).decode(csv), {
    bom: true,
    columns: true,
  }) as Record<string, string>[]
  const matrix = {
    fraud: { ALLOWED: 0, VIOLATING: 0, NEEDS_REVIEW: 0, FAILED: 0 },
    legitimate: { ALLOWED: 0, VIOLATING: 0, NEEDS_REVIEW: 0, FAILED: 0 },
  }
  const errors: {
    jobId: string
    historical: 'fraud' | 'legitimate'
    label: (typeof labels)[number]
  }[] = []
  for (const row of rows) {
    const id = row.job_id
    if (!id || !allowed.has(id)) continue
    const actual = row.fraudulent === '1' ? 'fraud' : 'legitimate'
    const result = state.completed.get(id)?.outcome
    const label =
      result?.state === 'classified' ? result.decision.label : 'FAILED'
    matrix[actual][label]++
    if ((actual === 'fraud') !== (label === 'VIOLATING'))
      errors.push({ jobId: id, historical: actual, label })
  }
  const total = (name: 'fraud' | 'legitimate') =>
    labels.reduce((sum, label) => sum + matrix[name][label], 0)
  if (total('fraud') !== 100 || total('legitimate') !== 300)
    throw new Error('Official class counts differ')
  const done = [...state.completed.values()].filter(
    ({ outcome }) => outcome.trace.executionId !== 'input-cap',
  )
  const attempts = done.flatMap(({ outcome }) =>
    outcome.trace.attempts.filter(
      ({ providerLatencyMs }) => providerLatencyMs !== undefined,
    ),
  )
  const cost = attempts.reduce(
    (sum, { cost }) => sum + (cost.status === 'estimated' ? cost.usd : 0),
    0,
  )
  const tp = matrix.fraud.VIOLATING
  const fp = matrix.legitimate.VIOLATING
  const fn = total('fraud') - tp
  const times = (values: number[]) => ({
    observed: values.length,
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
  })
  console.log(
    JSON.stringify(
      {
        denominator: allowed.size,
        notAdmitted: state.completed.size - done.length,
        dispatched: done.length + state.pending.size,
        unstarted: 0,
        unresolved: state.pending.size,
        matrix,
        precision: fraction(tp, tp + fp),
        recall: fraction(tp, tp + fn),
        f1: fraction(2 * tp, 2 * tp + fp + fn),
        triageRecall: fraction(tp + matrix.fraud.NEEDS_REVIEW, total('fraud')),
        definitiveCoverage: fraction(
          tp + fp + matrix.fraud.ALLOWED + matrix.legitimate.ALLOWED,
          allowed.size,
        ),
        latency: {
          provider: times(
            attempts.flatMap(
              ({ providerLatencyMs }) => providerLatencyMs ?? [],
            ),
          ),
          endToEnd: times(done.map(({ outcome }) => outcome.trace.latencyMs)),
          scheduling: times(
            done.flatMap(({ externalWaitMs }) => externalWaitMs ?? []),
          ),
        },
        tokens: Object.fromEntries(
          (['inputTokens', 'outputTokens', 'reasoningTokens'] as const).map(
            (key) => [
              key,
              {
                total: attempts.reduce(
                  (sum, { usage }) => sum + (usage[key] ?? 0),
                  0,
                ),
                reports: attempts.filter(
                  ({ usage }) => usage[key] !== undefined,
                ).length,
              },
            ],
          ),
        ),
        evidenceValidationFailures: attempts.filter(
          ({ error }) => error === 'FABRICATED_EVIDENCE',
        ).length,
        usagePricedUsd: cost,
        usdPerThousand: fraction(cost * 1000, allowed.size),
        reservedUsd: state.reservedNano / 1e9,
        missingUsage:
          attempts.filter(({ cost }) => cost.status === 'unavailable').length +
          state.pending.size,
        errors,
      },
      null,
      2,
    ),
  )
}
await main().catch(() => {
  console.error(
    'Official scoring declined. Check the approved private freeze and complete checkpoint.',
  )
  process.exitCode = 1
})
