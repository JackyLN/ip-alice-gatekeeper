import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'

type Observation = {
  kind: 'outcome'
  strategy: 'groq-only' | 'openai-only' | 'hybrid'
  stage: string
  outcome: LabelingOutcome
}
type Joined = { gold: 0 | 1; outcome: LabelingOutcome }
const outcomes = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
const label = (outcome: LabelingOutcome) =>
  outcome.state === 'classified' ? outcome.decision.label : 'FAILED'
const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0)
const ratio = (numerator: number, denominator: number) =>
  denominator ? numerator / denominator : null
const timing = (values: number[]) => {
  const numbers = values.toSorted((a, b) => a - b)
  const quantile = (p: number) =>
    numbers[Math.ceil(numbers.length * p) - 1] ?? null
  return {
    count: numbers.length,
    average: ratio(sum(numbers), numbers.length),
    p50: quantile(0.5),
    p95: quantile(0.95),
  }
}

function score(rows: Joined[], replay = false) {
  const matrix = [0, 1].map((gold) =>
    Object.fromEntries(
      outcomes.map((name) => [
        name,
        rows.filter(
          (item) => item.gold === gold && label(item.outcome) === name,
        ).length,
      ]),
    ),
  )
  const [legitimate, fraud] = matrix as [
    Record<(typeof outcomes)[number], number>,
    Record<(typeof outcomes)[number], number>,
  ]
  const tp = fraud.VIOLATING
  const fp = legitimate.VIOLATING
  const fn = fraud.ALLOWED + fraud.NEEDS_REVIEW + fraud.FAILED
  const attempts = rows.flatMap(({ outcome }) => outcome.trace.attempts)
  const count = (name: (typeof outcomes)[number]) =>
    fraud[name] + legitimate[name]
  const confirmed = attempts.filter(
    (attempt) => attempt.providerLatencyMs !== undefined,
  )
  const reportUsage = (
    key: 'inputTokens' | 'outputTokens' | 'reasoningTokens',
  ) => {
    const values = confirmed.flatMap(({ usage }) => usage[key] ?? [])
    return {
      total: values.length ? sum(values) : null,
      reportedRequests: values.length,
    }
  }
  const usd = sum(
    attempts.flatMap(({ cost }) =>
      cost.status === 'estimated' ? cost.usd : [],
    ),
  )
  return {
    count: rows.length,
    matrix: { legitimate, fraud },
    tp,
    fp,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
    classified: rows.length - count('FAILED'),
    coverage: ratio(count('ALLOWED') + count('VIOLATING'), rows.length),
    labels: Object.fromEntries(outcomes.map((name) => [name, count(name)])),
    requests: confirmed.length,
    errors: Object.fromEntries(
      [...new Set(attempts.flatMap(({ error }) => error ?? []))].map(
        (error) => [
          error,
          attempts.filter((attempt) => attempt.error === error).length,
        ],
      ),
    ),
    schemaFailures: attempts.filter(
      ({ error }) => error === 'INVALID_STRUCTURED_OUTPUT',
    ).length,
    evidenceFailures: attempts.filter(
      ({ error }) => error === 'FABRICATED_EVIDENCE',
    ).length,
    verifiedQuotes: sum(
      rows.map(({ outcome }) =>
        outcome.state === 'classified' ? outcome.evidence.length : 0,
      ),
    ),
    retries: attempts.filter(
      ({ retry }) =>
        retry &&
        retry.reason !== 'ESCALATE_REVIEW' &&
        retry.reason !== 'TECHNICAL_FALLBACK',
    ).length,
    input: reportUsage('inputTokens'),
    output: reportUsage('outputTokens'),
    reasoning: reportUsage('reasoningTokens'),
    providerLatencyMs: replay
      ? null
      : timing(confirmed.flatMap((attempt) => attempt.providerLatencyMs ?? [])),
    endToEndLatencyMs: replay
      ? null
      : timing(rows.map(({ outcome }) => outcome.trace.latencyMs)),
    admissionWaitMs: replay
      ? null
      : timing(attempts.flatMap((attempt) => attempt.admissionWaitMs ?? [])),
    usagePricedUsd: usd,
    usdPerThousand: rows.length ? (1000 * usd) / rows.length : null,
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { output: { type: 'string' } },
})
const [path] = positionals
if (!path || positionals.length !== 1)
  throw new Error('Provide one private pilot JSONL path')
const records = (await readFile(path, 'utf8'))
  .trimEnd()
  .split('\n')
  .map((line) => JSON.parse(line))
const meta = records[0]
const last = records.at(-1)
if (meta?.kind !== 'metadata' || last?.kind !== 'summary')
  throw new Error('Pilot artifact is incomplete')
const manifest = JSON.parse(
  await readFile(
    new URL('../datasets/phase-2b-preflight.json', import.meta.url),
    'utf8',
  ),
)
if (manifest.manifestId !== meta.manifestId)
  throw new Error('Manifest mismatch')
const ids = new Set<string>(manifest.pilot.jobIds)
const gold = new Map<string, 0 | 1>()
for (const line of (
  await readFile(
    new URL('../datasets/development-gold/development.jsonl', import.meta.url),
    'utf8',
  )
)
  .trimEnd()
  .split('\n')) {
  const item = JSON.parse(line)
  if (ids.has(item.jobId)) {
    if (gold.has(item.jobId) || (item.gold !== 0 && item.gold !== 1))
      throw new Error('Invalid pilot gold')
    gold.set(item.jobId, item.gold)
  }
}
if (gold.size !== ids.size) throw new Error('Missing development gold')
const sets = new Map<Observation['strategy'], Map<string, Joined>>()
for (const entry of records.slice(1, -1) as Observation[]) {
  const id = entry.outcome.trace.jobId
  const label = gold.get(id)
  if (label === undefined) throw new Error('Observed job outside pilot')
  const set = sets.get(entry.strategy) ?? new Map()
  if (set.has(id)) throw new Error('Duplicate strategy observation')
  set.set(id, { gold: label, outcome: entry.outcome })
  sets.set(entry.strategy, set)
}
const groq = sets.get('groq-only') ?? new Map<string, Joined>()
const openai = sets.get('openai-only') ?? new Map<string, Joined>()
const hybrid = sets.get('hybrid') ?? new Map<string, Joined>()
const paired = [...groq.entries()].flatMap(([id, a]) => {
  const b = openai.get(id)
  return b ? [{ id, a, b }] : []
})
const triggered = paired.filter(({ a }) => label(a.outcome) === 'NEEDS_REVIEW')
const replay = paired.map(
  ({ a, b }): Joined =>
    label(a.outcome) !== 'NEEDS_REVIEW'
      ? a
      : {
          ...b,
          outcome: {
            ...b.outcome,
            trace: {
              ...b.outcome.trace,
              attempts: [
                ...a.outcome.trace.attempts,
                ...b.outcome.trace.attempts,
              ],
            },
          },
        },
)
const report = {
  runId: meta.runId,
  stopReason: last.stopReason,
  scorerVersion: 'phase-2b-pilot-1',
  planned: ids.size,
  pairedCount: paired.length,
  groq: score([...groq.values()]),
  openai: score([...openai.values()]),
  hybridReplay: {
    ...score(replay, true),
    escalations: triggered.length,
    resolvedToDefinitive: triggered.filter(({ b }) =>
      ['ALLOWED', 'VIOLATING'].includes(label(b.outcome)),
    ).length,
    missedFraudAllowedIds: paired
      .filter(({ a }) => a.gold === 1 && label(a.outcome) === 'ALLOWED')
      .map(({ id }) => id),
    addedFalsePositiveIds: triggered
      .filter(({ a, b }) => a.gold === 0 && label(b.outcome) === 'VIOLATING')
      .map(({ id }) => id),
  },
  hybridActual: [...hybrid].map(([id, { outcome }]) => ({
    id,
    label: label(outcome),
    attemptCount: outcome.trace.attempts.length,
    latencyMs: outcome.trace.latencyMs,
  })),
  disagreements: paired
    .filter(({ a, b }) => label(a.outcome) !== label(b.outcome))
    .map(({ id, a, b }) => ({
      id,
      gold: a.gold,
      groq: label(a.outcome),
      openai: label(b.outcome),
    })),
  budget: last,
}
const json = JSON.stringify(report, null, 2) + '\n'
if (values.output)
  await writeFile(values.output, json, { mode: 0o600, flag: 'wx' })
else process.stdout.write(json)
