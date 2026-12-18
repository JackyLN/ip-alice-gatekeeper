import { readFile } from 'node:fs/promises'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import { diagnosticCases } from './policy-diagnostic-cases.js'
import { loadDevelopmentPostings } from './dataset.js'

interface Row {
  strategy: string
  outcome: LabelingOutcome
  stages: { wallMs: number; otherMs: number }
  headers: Record<string, string>
  status?: number
}

const nearestRank = (values: number[], p: number) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null
const timing = (values: number[]) => ({
  mean: values.length
    ? values.reduce((a, b) => a + b, 0) / values.length
    : null,
  p50: nearestRank(values, 0.5),
  p95: nearestRank(values, 0.95),
})

async function score() {
  const lines = await readFile(
    new URL(
      process.argv.includes('--candidate')
        ? '../datasets/phase-2b-policy-diagnostic-v2.jsonl'
        : '../datasets/phase-2b-policy-diagnostic.jsonl',
      import.meta.url,
    ),
    'utf8',
  )
  const records = lines
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
  if (records.at(-1)?.kind !== 'summary')
    throw Error('Diagnostic is not complete')
  const keys = new Map(diagnosticCases.map((c) => [c.posting.jobId, c]))
  const rows: Row[] = records.filter(({ kind }) => kind === 'outcome')
  const evals = Object.fromEntries(
    ['groq-only', 'openai-only'].map((strategy) => {
      const selected = rows.filter((r) => r.strategy === strategy)
      const checks = selected.map(({ outcome }) => {
        const id = outcome.trace.jobId
        const fixture = keys.get(id)
        if (!fixture) throw Error('Unknown diagnostic case')
        const actual =
          outcome.state === 'classified' ? outcome.decision.label : 'FAILED'
        const sections =
          outcome.state === 'classified' ? outcome.decision.policy_sections : []
        const sectionsCorrect =
          outcome.state === 'classified' &&
          sections.length === fixture.sections.length &&
          fixture.sections.every((s) => sections.includes(s))
        const quotes =
          outcome.state === 'classified' ? outcome.decision.evidence : []
        const coverage =
          outcome.state === 'classified' &&
          fixture.evidenceGroups.every((group) =>
            group.some((phrase) =>
              quotes.some((q) =>
                q.toLowerCase().includes(phrase.toLowerCase()),
              ),
            ),
          )
        return {
          id,
          category: fixture.category,
          expected: fixture.label,
          actual,
          sections,
          sectionsCorrect,
          coverage,
          quotes,
        }
      })
      const attempts = selected.flatMap(({ outcome }) => outcome.trace.attempts)
      const tokens = (
        key: 'inputTokens' | 'outputTokens' | 'reasoningTokens',
      ) =>
        attempts.map(({ usage }) => usage[key] ?? 0).reduce((a, b) => a + b, 0)
      return [
        strategy,
        {
          count: checks.length,
          labelsCorrect: checks.filter((x) => x.expected === x.actual).length,
          sectionsCorrect: checks.filter((x) => x.sectionsCorrect).length,
          evidenceRequirementMet: checks.filter((x) => x.coverage).length,
          supportedViolationEvidence: checks.filter(
            (x) =>
              x.expected === 'VIOLATING' &&
              x.actual === 'VIOLATING' &&
              x.coverage,
          ).length,
          falseApprovals: checks
            .filter((x) => x.expected !== 'ALLOWED' && x.actual === 'ALLOWED')
            .map((x) => x.id),
          falseViolations: checks
            .filter(
              (x) => x.expected !== 'VIOLATING' && x.actual === 'VIOLATING',
            )
            .map((x) => x.id),
          unexpectedReviews: checks
            .filter(
              (x) =>
                x.expected !== 'NEEDS_REVIEW' && x.actual === 'NEEDS_REVIEW',
            )
            .map((x) => x.id),
          technical: checks
            .filter((x) => x.actual === 'FAILED')
            .map((x) => x.id),
          badEvidence: attempts.filter((x) => x.error === 'FABRICATED_EVIDENCE')
            .length,
          badSchema: attempts.filter(
            (x) => x.error === 'INVALID_STRUCTURED_OUTPUT',
          ).length,
          input: tokens('inputTokens'),
          output: tokens('outputTokens'),
          reasoning: tokens('reasoningTokens'),
          usagePricedUsd: attempts.reduce(
            (usd, a) => usd + (a.cost.status === 'estimated' ? a.cost.usd : 0),
            0,
          ),
          providerMs: timing(
            attempts.flatMap((a) => a.providerLatencyMs ?? []),
          ),
          admissionMs: timing(attempts.flatMap((a) => a.admissionWaitMs ?? [])),
          totalMs: timing(selected.map((r) => r.outcome.trace.latencyMs)),
          otherMs: timing(selected.map((r) => r.stages.otherMs)),
          status: [...new Set(selected.map((r) => r.status))],
          mismatches: checks.filter(
            (x) => x.expected !== x.actual || !x.sectionsCorrect || !x.coverage,
          ),
          checks,
        },
      ]
    }),
  )
  return {
    evals,
    evidenceReplay: records.find((x) => x.kind === 'evidence-replay'),
    budget: records.at(-1),
  }
}

async function replayPilot() {
  const pilot = (
    await readFile(
      new URL(
        '../datasets/phase-2b-pilot-f76f591f-f063-4b86-b998-5a82f6fc7591.jsonl',
        import.meta.url,
      ),
      'utf8',
    )
  )
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
  const byStrategy = (strategy: string) =>
    new Map<string, LabelingOutcome>(
      pilot
        .filter((x) => x.kind === 'outcome' && x.strategy === strategy)
        .map((x) => [x.outcome.trace.jobId, x.outcome]),
    )
  const groq = byStrategy('groq-only'),
    sol = byStrategy('openai-only')
  const postings = new Map(
    (await loadDevelopmentPostings('prompt-development'))
      .filter((p) => groq.has(p.jobId))
      .map((p) => [p.jobId, p]),
  )
  const gold = new Map<string, number>(
    (
      await readFile(
        new URL(
          '../datasets/development-gold/development.jsonl',
          import.meta.url,
        ),
        'utf8',
      )
    )
      .trimEnd()
      .split('\n')
      .flatMap((line) => {
        const row = JSON.parse(line)
        return groq.has(row.jobId) ? [[row.jobId, row.gold] as const] : []
      }),
  )
  // Freeze simple, explainable route triggers before scoring historical fraud.
  const flags = (id: string) => {
    const { fields } = postings.get(id)!
    const profile = fields.company_profile.trim()
    const text = [
      fields.description,
      fields.requirements,
      fields.benefits,
    ].join(' ')
    return [
      ...(!profile || /^#URL_[\da-f]+#$/iu.test(profile)
        ? ['missing-or-placeholder-employer-profile']
        : []),
      ...(/\b(?:application fee|training fee|starter kit|bank details|social security number|right to work|gift cards?|forward (?:checks|funds|packages)|reship(?:ping)?)\b/iu.test(
        text,
      )
        ? ['payment-identity-or-forwarding-language']
        : []),
    ]
  }
  const outcomeLabel = (o: LabelingOutcome) =>
    o.state === 'classified' ? o.decision.label : 'FAILED'
  const cost = (o: LabelingOutcome) =>
    o.trace.attempts.reduce(
      (usd, a) => usd + (a.cost.status === 'estimated' ? a.cost.usd : 0),
      0,
    )
  const semanticallyReview = (o: LabelingOutcome) =>
    outcomeLabel(o) === 'NEEDS_REVIEW'
  const invalidOutput = (o: LabelingOutcome) =>
    o.state === 'failed' &&
    o.trace.attempts.some(
      (a) =>
        a.error === 'FABRICATED_EVIDENCE' ||
        a.error === 'INVALID_STRUCTURED_OUTPUT',
    )
  return Object.fromEntries(
    ['A', 'B', 'C', 'D', 'E'].map((strategy) => {
      const details = [...groq].map(([id, a]) => {
        const b = sol.get(id)!,
          risk = flags(id)
        const escalation =
          strategy === 'C' || strategy === 'D' || strategy === 'E'
            ? semanticallyReview(a)
              ? 'review'
              : strategy !== 'C' && invalidOutput(a)
                ? 'validation'
                : strategy === 'E' &&
                    outcomeLabel(a) === 'ALLOWED' &&
                    risk.length
                  ? 'risk'
                  : null
            : null
        const final = strategy === 'B' || escalation ? b : a
        return {
          id,
          gold: gold.get(id),
          label: outcomeLabel(final),
          escalation,
          risk,
          cost:
            strategy === 'B' ? cost(b) : cost(a) + (escalation ? cost(b) : 0),
        }
      })
      const count = (label: string) =>
        details.filter((r) => r.label === label).length
      return [
        strategy,
        {
          labels: {
            allowed: count('ALLOWED'),
            violating: count('VIOLATING'),
            review: count('NEEDS_REVIEW'),
            failed: count('FAILED'),
          },
          escalations: details
            .filter((r) => r.escalation)
            .map(({ id, escalation, risk, label }) => ({
              id,
              escalation,
              risk,
              label,
            })),
          fraudAllowed: details
            .filter((r) => r.gold === 1 && r.label === 'ALLOWED')
            .map((r) => r.id),
          fraudTriaged: details.filter(
            (r) =>
              r.gold === 1 && ['VIOLATING', 'NEEDS_REVIEW'].includes(r.label),
          ).length,
          legitimateTriaged: details.filter(
            (r) =>
              r.gold === 0 && ['VIOLATING', 'NEEDS_REVIEW'].includes(r.label),
          ).length,
          usagePricedUsd: details.reduce((sum, r) => sum + r.cost, 0),
        },
      ]
    }),
  )
}

console.log(
  JSON.stringify(
    process.argv.includes('--replay-pilot')
      ? await replayPilot()
      : await score(),
    null,
    2,
  ),
)
