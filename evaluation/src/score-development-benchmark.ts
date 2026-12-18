import { resumedObservations } from './resume-development.js'
import { readFile } from 'node:fs/promises'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import { loadDevelopmentPostings } from './dataset.js'
import { benchmarkRisk } from './development-benchmark.js'
import { freshDevelopmentControls } from './development-benchmark-cases.js'

type Gold = 0 | 1
type Observation = {
  kind: 'outcome'
  stage: string
  strategy: 'groq-only' | 'openai-only' | 'hybrid'
  version: string
  externalWaitMs?: number
  outcome: LabelingOutcome
  headers: {
    provider: string
    status: number
    limits: Record<string, string>
  }[]
}
type Joined = {
  id: string
  gold: Gold
  outcome: LabelingOutcome
  reason?: string
  externalWaitMs?: number
}
const endpoints = ['groq-only', 'openai-only'] as const
const labels = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
const label = (o: LabelingOutcome) =>
  o.state === 'classified' ? o.decision.label : 'FAILED'
const frac = (n: number, d: number) => (d ? n / d : null)
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
const timing = (a: number[]) => {
  const s = a.toSorted((x, y) => x - y)
  return {
    count: a.length,
    mean: frac(sum(a), a.length),
    p50: s[Math.ceil(s.length * 0.5) - 1] ?? null,
    p95: s[Math.ceil(s.length * 0.95) - 1] ?? null,
  }
}
const cost = (o: LabelingOutcome) =>
  sum(
    o.trace.attempts.flatMap((a) =>
      a.cost.status === 'estimated' ? [a.cost.usd] : [],
    ),
  )
const read = async (name: string) =>
  readFile(new URL(`../datasets/${name}`, import.meta.url), 'utf8')
const path = 'phase-2b-development-benchmark.jsonl'
const rows = (await read(path))
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))
const resumed = process.argv.includes('--include-phase-5')
  ? await resumedObservations()
  : undefined
const observations = rows.filter(
  (r) =>
    r.kind === 'outcome' &&
    !(
      r.outcome.code === 'CANCELLED' &&
      r.headers.length === 0 &&
      r.outcome.trace.attempts.every(
        (a: { providerLatencyMs?: number }) =>
          a.providerLatencyMs === undefined,
      )
    ),
) as Observation[]
if (resumed) observations.push(...(resumed.observations as Observation[]))
const meta = rows.find((r) => r.kind === 'metadata')
const manifest = JSON.parse(await read('phase-2b-preflight.json'))
if (meta.manifestId !== manifest.manifestId)
  throw Error('Mismatched comparison manifest')
const promptSelection = rows.findLast((r) => r.kind === 'prompt-selection')
const selected = promptSelection?.version
const select = (strategy: string, version: string) =>
  new Map(
    observations
      .filter((o) => o.strategy === strategy && o.version === version)
      .map((o) => [o.outcome.trace.jobId, o]),
  )
const allowedIds = new Set<string>(manifest.comparison.jobIds)
async function goldFor(
  ids: ReadonlySet<string>,
  split: 'selection' | 'validation',
) {
  const gold = new Map<string, Gold>()
  for (const line of (await read(`development-gold/${split}.jsonl`))
    .trimEnd()
    .split('\n')) {
    const row = JSON.parse(line)
    if (ids.has(row.jobId)) {
      if (gold.has(row.jobId) || ![0, 1].includes(row.gold))
        throw Error('Invalid scoring gold')
      gold.set(row.jobId, row.gold)
    }
  }
  if (gold.size !== ids.size) throw Error('Missing gold')
  return gold
}
const gold = await goldFor(allowedIds, 'selection')
const left = select('groq-only', selected),
  right = select('openai-only', selected)
const common = [...allowedIds].filter((id) => left.has(id) && right.has(id))
const postings = new Map(
  (await loadDevelopmentPostings('model-selection'))
    .filter((p) => allowedIds.has(p.jobId))
    .map((p) => [p.jobId, p]),
)
const risk = (id: string) => benchmarkRisk(postings.get(id)!)
const byModel = (
  map: Map<string, Observation>,
  ids: string[],
  truth = gold,
): Joined[] =>
  ids.map((id) => ({
    id,
    gold: truth.get(id)!,
    outcome: map.get(id)!.outcome,
    externalWaitMs: map.get(id)!.externalWaitMs,
  }))
function score(joined: Joined[], planned: number, replay = false) {
  const matrix = Object.fromEntries(
    ['legitimate', 'fraud'].map((key, i) => [
      key,
      Object.fromEntries(
        labels.map((l) => [
          l,
          joined.filter((j) => j.gold === i && label(j.outcome) === l).length,
        ]),
      ),
    ]),
  ) as Record<string, Record<(typeof labels)[number], number>>
  const f = matrix.fraud!,
    l = matrix.legitimate!
  const fn = f.ALLOWED + f.NEEDS_REVIEW + f.FAILED
  const tp = f.VIOLATING,
    fp = l.VIOLATING
  const attempts = joined
    .flatMap((j) => j.outcome.trace.attempts)
    .filter((a) => a.providerLatencyMs !== undefined)
  const declined = attempts.filter(
    (a) =>
      a.error &&
      a.error !== 'FABRICATED_EVIDENCE' &&
      a.error !== 'UNKNOWN_POLICY_SECTION' &&
      a.error !== 'LABEL_POLICY_CONFLICT' &&
      a.error !== 'INVALID_STRUCTURED_OUTPUT' &&
      a.error !== 'IDENTITY_MISMATCH',
  )
  const evidenceFailures = attempts.filter(
    (a) => a.error === 'FABRICATED_EVIDENCE',
  ).length
  const sectionFailures = attempts.filter((a) =>
    ['UNKNOWN_POLICY_SECTION', 'LABEL_POLICY_CONFLICT'].includes(a.error ?? ''),
  ).length
  const validated = attempts.filter((a) => a.outcome === 'validated').length
  const usd = sum(joined.map((j) => cost(j.outcome)))
  const usage = (key: 'inputTokens' | 'outputTokens' | 'reasoningTokens') => ({
    total: sum(attempts.flatMap((a) => a.usage[key] ?? [])),
    reported: attempts.filter((a) => a.usage[key] !== undefined).length,
  })
  const n = joined.length
  return {
    observed: n,
    ...(resumed && {
      unresolved: joined.filter(
        (a) => a.outcome.trace.executionId === 'unresolved-dispatch',
      ).length,
      technicalFailureRate: frac(f.FAILED + l.FAILED, n),
      evidenceFailureRatePerDispatch: frac(evidenceFailures, attempts.length),
      missingPricedUsage: attempts.filter(
        (attempt) => attempt.cost.status === 'unavailable',
      ).length,
    }),
    planned,
    notStarted: planned - n,
    matrix,
    labels: Object.fromEntries(labels.map((x) => [x, f[x] + l[x]])),
    tp,
    fp,
    fn,
    precision: frac(tp, tp + fp),
    recall: frac(tp, tp + fn),
    f1: frac(2 * tp, 2 * tp + fp + fn),
    coverage: frac(f.ALLOWED + l.ALLOWED + tp + fp, n),
    triageRecall: frac(tp + f.NEEDS_REVIEW, tp + fn),
    legitimateReview: l.NEEDS_REVIEW,
    fraudAllowed: f.ALLOWED,
    reviewRate: frac(f.NEEDS_REVIEW + l.NEEDS_REVIEW, n),
    escalations: joined
      .filter((x) => x.reason)
      .reduce<
        Record<string, number>
      >((a, r) => ({ ...a, [r.reason!]: 1 + (a[r.reason!] ?? 0) }), {}),
    escalationsRate: frac(joined.filter((x) => x.reason).length, n),
    evidenceFailures,
    sectionFailures,
    validated,
    evidenceValidity: frac(validated, validated + evidenceFailures),
    policyReferenceValidity: frac(
      validated + evidenceFailures,
      validated + evidenceFailures + sectionFailures,
    ),
    schemaFailures: attempts.filter(
      (a) => a.error === 'INVALID_STRUCTURED_OUTPUT',
    ).length,
    calls: attempts.length,
    providerResponses: attempts.length - declined.length,
    transportFailures: declined.length,
    retries: attempts.filter(
      (a) =>
        a.retry &&
        [
          'TRANSPORT_FAILURE',
          'PROVIDER_TIMEOUT',
          'PROVIDER_RATE_LIMIT',
        ].includes(a.retry.reason),
    ).length,
    tokens: {
      input: usage('inputTokens'),
      output: usage('outputTokens'),
      reasoning: usage('reasoningTokens'),
    },
    latency: replay
      ? null
      : {
          provider: timing(attempts.flatMap((a) => a.providerLatencyMs ?? [])),
          admission: timing(attempts.flatMap((a) => a.admissionWaitMs ?? [])),
          ...(resumed && {
            schedulingWait: timing(
              joined.flatMap(({ externalWaitMs }) => externalWaitMs ?? []),
            ),
            schedulingToOutcome: timing(
              joined.flatMap(({ externalWaitMs, outcome }) =>
                externalWaitMs === undefined ||
                outcome.trace.executionId === 'unresolved-dispatch'
                  ? []
                  : [externalWaitMs + outcome.trace.latencyMs],
              ),
            ),
          }),
          validation: timing(
            attempts.flatMap((a) => a.validationLatencyMs ?? []),
          ),
          endToEnd: timing(
            joined.flatMap((a) =>
              a.outcome.trace.executionId === 'unresolved-dispatch'
                ? []
                : [a.outcome.trace.latencyMs],
            ),
          ),
        },
    usagePricedUsd: usd,
    usdPerThousand: frac(usd * 1000, n),
  }
}
function replay(route: string): Joined[] {
  return common.map((id) => {
    const a = left.get(id)!.outcome,
      b = right.get(id)!.outcome
    const failure = a.state === 'failed' && a.trace.attempts.length > 0
    const validation =
      failure &&
      a.trace.attempts.some((t) =>
        [
          'FABRICATED_EVIDENCE',
          'INVALID_STRUCTURED_OUTPUT',
          'UNKNOWN_POLICY_SECTION',
          'LABEL_POLICY_CONFLICT',
          'IDENTITY_MISMATCH',
        ].includes(t.error ?? ''),
      )
    const transient =
      failure &&
      a.trace.attempts.some((t) =>
        [
          'TRANSPORT_FAILURE',
          'PROVIDER_TIMEOUT',
          'PROVIDER_RATE_LIMIT',
        ].includes(t.error ?? ''),
      )
    const reason =
      label(a) === 'NEEDS_REVIEW'
        ? 'review'
        : route !== 'C' && validation
          ? 'validation'
          : route !== 'C' && transient
            ? 'transport'
            : route === 'E' && label(a) === 'ALLOWED' && risk(id).length
              ? 'risk'
              : undefined
    return {
      id,
      gold: gold.get(id)!,
      reason,
      outcome: reason
        ? {
            ...b,
            trace: {
              ...b.trace,
              attempts: [...a.trace.attempts, ...b.trace.attempts],
            },
          }
        : a,
    }
  })
}
function controlScore(strategy: string, version: string) {
  const indexed = select(strategy, version)
  const entries = freshDevelopmentControls.flatMap((c) => {
    const o = indexed.get(c.posting.jobId)?.outcome
    if (!o) return []
    const d = o.state === 'classified' ? o.decision : undefined
    const sections = d?.policy_sections
    return [
      {
        id: c.posting.jobId,
        label: label(o),
        expected: c.label,
        exactSections:
          sections?.length === c.sections.length &&
          c.sections.every((x) => sections.includes(x)),
        evidenceCues:
          !!d &&
          c.evidence.every((x) =>
            d.evidence.some((q) => q.toLowerCase().includes(x.toLowerCase())),
          ),
        quotes: d?.evidence ?? [],
        cost: cost(o),
        attempts: o.trace.attempts.map(
          ({
            providerLatencyMs,
            admissionWaitMs,
            validationLatencyMs,
            usage,
            error,
          }) => ({
            providerLatencyMs,
            admissionWaitMs,
            validationLatencyMs,
            usage,
            error,
          }),
        ),
      },
    ]
  })
  const tries = entries.flatMap((x) => x.attempts)
  return {
    count: entries.length,
    correct: entries.filter((e) => e.label === e.expected).length,
    exactSections: entries.filter((e) => e.exactSections).length,
    supportingViolations: entries.filter(
      (e) =>
        e.expected === 'VIOLATING' && e.label === 'VIOLATING' && e.evidenceCues,
    ).length,
    evidenceFailures: tries.filter((x) => x.error === 'FABRICATED_EVIDENCE')
      .length,
    cost: sum(entries.map((e) => e.cost)),
    tokens: {
      input: sum(tries.flatMap((t) => t.usage.inputTokens ?? [])),
      output: sum(tries.flatMap((t) => t.usage.outputTokens ?? [])),
    },
    providerMs: timing(tries.flatMap((t) => t.providerLatencyMs ?? [])),
    entries,
  }
}
const versions = ['recruitment-labeling-1', 'recruitment-labeling-2']
const validationManifest = rows.findLast(
  (r) => r.kind === 'validation-manifest',
)
let validation: ReturnType<typeof score> | undefined
if (validationManifest) {
  const ids: string[] = validationManifest.jobIds
  const truth = await goldFor(new Set(ids), 'validation')
  const results = select(
    validationManifest.strategy,
    validationManifest.version,
  )
  validation = score(
    byModel(
      results,
      ids.filter((id) => results.has(id)),
      truth,
    ),
    ids.length,
  )
}
const hybrid = observations.filter((o) => o.stage === 'live-hybrid')
const routes = {
  A: score(byModel(left, common), 75),
  B: score(byModel(right, common), 75),
  C: score(replay('C'), 75, true),
  D: score(replay('D'), 75, true),
  E: score(replay('E'), 75, true),
}
const projections = Object.fromEntries(
  Object.entries(routes).map(([route, stats]) => [
    route,
    stats.usdPerThousand === null || stats.reviewRate === null
      ? null
      : {
          basis: stats.observed,
          usdPerThousand: stats.usdPerThousand,
          reviewRate: stats.reviewRate,
          costPer200k: stats.usdPerThousand * 200,
          costPer6m: stats.usdPerThousand * 6000,
          costMonthlyWithOneBackfill: stats.usdPerThousand * 12000,
          costMonthlyWithTwoBackfills: stats.usdPerThousand * 18000,
          costMonthlyAt10x: stats.usdPerThousand * 60000,
          reviewPerDay: Math.round(stats.reviewRate * 200000),
          reviewPerMonth: Math.round(stats.reviewRate * 6000000),
          reviewPerDay10x: Math.round(stats.reviewRate * 2000000),
        },
  ]),
)

console.log(
  JSON.stringify(
    {
      planned: {
        count: allowedIds.size,
        fraud: [...gold.values()].filter((x) => x === 1).length,
      },
      selected,
      promptSelection,
      available: {
        groq: score(
          byModel(
            left,
            [...allowedIds].filter((id) => left.has(id)),
          ),
          75,
        ),
        openai: score(
          byModel(
            right,
            [...allowedIds].filter((id) => right.has(id)),
          ),
          75,
        ),
      },
      comparable: {
        cohort: common,
        fraud: common.filter((id) => gold.get(id) === 1).length,
        ...routes,
      },
      promptComparison: Object.fromEntries(
        endpoints.map((s) => [
          s,
          Object.fromEntries(
            versions.map((v) => [
              v,
              {
                controls: controlScore(s, v),
                subset: score(
                  byModel(
                    select(s, v),
                    meta.promptSubset.filter((id: string) =>
                      select(s, v).has(id),
                    ),
                  ),
                  meta.promptSubset.length,
                ),
              },
            ]),
          ),
        ]),
      ),
      validation,
      projections,
      disagreements: common
        .filter(
          (id) =>
            label(left.get(id)!.outcome) !== label(right.get(id)!.outcome),
        )
        .map((id) => ({
          id,
          gold: gold.get(id),
          groq: label(left.get(id)!.outcome),
          openai: label(right.get(id)!.outcome),
        })),
      hybrid: hybrid.map(({ outcome, headers }) => ({
        id: outcome.trace.jobId,
        label: label(outcome),
        trace: outcome.trace.attempts.map((a) => ({
          provider: a.provider,
          retry: a.retry,
          error: a.error,
        })),
        cost: cost(outcome),
        http: headers.map((h) => h.status),
        endToEndMs: outcome.trace.latencyMs,
      })),
      receipts: rows.filter(
        (r) => r.kind === 'summary' || r.kind === 'validation-summary',
      ),
    },
    null,
    2,
  ),
)
