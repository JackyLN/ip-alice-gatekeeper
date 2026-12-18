import { open, readFile, unlink } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import {
  buildPrompt,
  createInferenceBudget,
  createLiveLabelingRun,
  diagnosticPromptVersion,
  promptVersion,
  readLiveConfiguration,
  tokenReservation,
} from '@gatekeeper/ai-harness'
import type {
  LabelingOutcome,
  LabelingPosting,
  LabelingPromptVersion,
  LiveStrategy,
} from '@gatekeeper/ai-harness'
import { loadDevelopmentPostings, postingChecksums, sha256 } from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'
import { freshDevelopmentControls as controls } from './development-benchmark-cases.js'

const artifact = new URL(
  '../datasets/phase-2b-development-benchmark.jsonl',
  import.meta.url,
)
const manifestId =
  '66f3e4ab2a43606db3b6c37586acf3c1f7febdd1c66190048d494faa30aaa56d'
const ceilingUsd = 5
const outputCap = 1024
const validationSize = 20
const strategies = ['groq-only', 'openai-only'] as const
type Single = (typeof strategies)[number]
const keepHeaders = [
  'x-ratelimit-limit-requests',
  'x-ratelimit-limit-tokens',
  'x-ratelimit-remaining-requests',
  'x-ratelimit-remaining-tokens',
  'x-ratelimit-reset-requests',
  'x-ratelimit-reset-tokens',
  'retry-after',
]

function safeResponseHeaders(headers: Headers) {
  return Object.fromEntries(
    keepHeaders.flatMap((key) => {
      const value = headers.get(key)
      return value && /^[0-9.dhms]{1,40}$/u.test(value) ? [[key, value]] : []
    }),
  )
}

const estimate = (
  posting: LabelingPosting,
  policy: Awaited<ReturnType<typeof loadDevelopmentPolicy>>,
  version: LabelingPromptVersion,
) =>
  tokenReservation(
    Buffer.byteLength(JSON.stringify(buildPrompt(posting, policy, version))),
  )
const expectedLabel = (outcome: LabelingOutcome) =>
  outcome.state === 'classified' ? outcome.decision.label : 'FAILED'
export function benchmarkRisk(posting: LabelingPosting) {
  const p = posting.fields.company_profile?.trim() ?? ''
  const text = [
    posting.fields.description,
    posting.fields.requirements,
    posting.fields.benefits,
  ].join(' ')
  return [
    ...(!p || /^#URL_[\da-f]+#$/iu.test(p)
      ? ['missing-or-placeholder-employer-profile']
      : []),
    ...(/\b(?:application fee|training fee|starter kit|bank details|social security number|right to work|gift cards?|forward (?:checks|funds|packages)|reship(?:ping)?)\b/iu.test(
      text,
    )
      ? ['payment-identity-or-forwarding-language']
      : []),
  ]
}

async function main() {
  const option = process.argv[2]
  if (
    ![
      '--preflight',
      '--execute-approved-benchmark',
      '--resume-approved-benchmark',
      '--execute-frozen-validation',
      '--freeze-openai-validation',
    ].includes(option ?? '') ||
    process.argv.length !== 3
  )
    throw Error('Explicit benchmark mode required')
  const manifest = JSON.parse(
    await readFile(
      new URL('../datasets/phase-2b-preflight.json', import.meta.url),
      'utf8',
    ),
  )
  const { manifestId: recordedId, ...body } = manifest
  if (
    recordedId !== manifestId ||
    sha256(JSON.stringify(body)) !== manifestId ||
    manifest.comparison.splitChecksum !== postingChecksums.selection ||
    manifest.comparison.jobIds.length !== 75 ||
    new Set(manifest.comparison.jobIds).size !== 75
  )
    throw Error('Changed benchmark manifest')
  const [policy, pool, envData] = await Promise.all([
    loadDevelopmentPolicy('v1'),
    loadDevelopmentPostings('model-selection'),
    readFile(new URL('../../.env', import.meta.url), 'utf8'),
  ])
  if (policy.contentHash !== manifest.policyHash)
    throw Error('Changed benchmark policy')
  const byId = new Map(pool.map((p) => [p.jobId, p]))
  const comparison = manifest.comparison.jobIds.map((id: string) => {
    const p = byId.get(id)
    if (!p) throw Error('Outside selection split')
    return p
  }) as LabelingPosting[]
  const promptSubset = comparison.slice(0, 6)
  const settings = parseEnv(envData)
  const config = (strategy: LiveStrategy) =>
    readLiveConfiguration({
      ...settings,
      LLM_STRATEGY: strategy,
      GROQ_REASONING_EFFORT: 'low',
      OPENAI_REASONING_EFFORT: 'low',
      GROQ_CONCURRENCY: '1',
      GROQ_REQUESTS_PER_MINUTE: '8',
      GROQ_TOKENS_PER_MINUTE: '8000',
      OPENAI_CONCURRENCY: '3',
      OPENAI_REQUESTS_PER_MINUTE: '60',
      OPENAI_TOKENS_PER_MINUTE: '100000',
      GROQ_MAX_OUTPUT_TOKENS: String(outputCap),
      OPENAI_MAX_OUTPUT_TOKENS: String(outputCap),
      LLM_MAX_PRIMARY_ATTEMPTS: '1',
      LLM_MAX_ESCALATION_ATTEMPTS: '1',
      LLM_DEADLINE_MS: '120000',
      LLM_REQUEST_TIMEOUT_MS: '30000',
      LLM_TECHNICAL_FALLBACK: 'false',
      LLM_ESCALATE_ON_REVIEW: 'true',
    })
  const { groq, openai } = config('hybrid')
  if (!groq || !openai) throw Error('Invalid provider configuration')
  const v2 = diagnosticPromptVersion
  const maxPrompt = Math.max(
    ...[...comparison, ...controls.map((c) => c.posting)].flatMap((p) => [
      estimate(p, policy, promptVersion),
      estimate(p, policy, v2),
    ]),
  )
  const callCap = (input: number, price: typeof groq.pricing) =>
    (input * price.inputUsdPerMillion + outputCap * price.outputUsdPerMillion) /
    1e6
  const compareCap =
    (75 + promptSubset.length + controls.length * 2 + 2) *
    (callCap(maxPrompt, groq.pricing) + callCap(maxPrompt, openai.pricing))
  const validationCap = validationSize * callCap(12512, openai.pricing)
  if (compareCap + validationCap >= ceilingUsd)
    throw Error('Plan exceeds approved budget')
  const preflight = {
    manifestId,
    promptSubset: promptSubset.map((p) => p.jobId),
    comparisonCount: 75,
    freshControls: controls.length,
    maxPrompt,
    compareCap,
    validationCap,
    ceilingUsd,
  }
  if (option === '--preflight') {
    console.log(JSON.stringify(preflight))
    return
  }

  if (option === '--freeze-openai-validation') {
    const rows = (await readFile(artifact, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const end = rows.at(-1)
    const selected = rows.findLast((r) => r.kind === 'prompt-selection')
    const comparison = rows.findLast((r) => r.kind === 'comparison-complete')
    if (
      end?.kind !== 'summary' ||
      (selected?.version !== v2 && selected?.version !== promptVersion) ||
      comparison?.available?.['openai-only'] !== 75 ||
      rows.some((r) => r.kind === 'frozen-selection')
    )
      throw Error('Comparison is not ready for predeclared validation')
    const handle = await open(artifact, 'a', 0o600)
    try {
      await handle.appendFile(
        JSON.stringify({
          kind: 'frozen-selection',
          completedAt: new Date().toISOString(),
          config: {
            strategy: 'openai-only',
            version: selected.version,
            reason:
              'Prefer full-cohort baseline with fresh policy conformance and strict evidence validity while Groq pairing is quota limited. Preserve replay as exploratory and triage separately.',
          },
        }) + '\n',
      )
      await handle.sync()
    } finally {
      await handle.close()
    }
    return
  }

  let remaining = ceilingUsd
  let frozen:
    | { strategy: Single; version: LabelingPromptVersion; reason: string }
    | undefined
  let requestsRemaining: number | undefined
  const validating = option === '--execute-frozen-validation'
  const resuming = option === '--resume-approved-benchmark'
  const past =
    validating || resuming
      ? (await readFile(artifact, 'utf8'))
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
      : []
  if (validating || resuming) {
    const end = past.at(-1)
    const selection = past.findLast((r) => r.kind === 'frozen-selection')
    const durationMs = Date.now() - Date.parse(end?.completedAt)
    const validTail =
      end?.kind === 'summary' ||
      end?.kind === 'frozen-selection' ||
      end?.kind === 'validation-summary'
    if (
      !validTail ||
      (validating &&
        (!selection || past.some((r) => r.kind === 'validation-started'))) ||
      (resuming && (!Number.isFinite(durationMs) || durationMs < 60_000))
    ) {
      throw Error('Benchmark is not ready to append another stage')
    }
    // All prior phase receipts are additive and include unknown-usage reservations.
    const accounted = past
      .filter((r) => r.kind === 'summary' || r.kind === 'validation-summary')
      .reduce((total, r) => total + r.accountedUsd, 0)
    if (!Number.isFinite(accounted) || accounted >= ceilingUsd)
      throw Error('No approved budget remains')
    remaining -= accounted
    if (validating) frozen = selection.config
  }
  const ledger = createInferenceBudget(remaining, {
    groq: { ...groq, rateInputEstimate: (n) => Math.ceil((n - 512) / 2) + 512 },
    openai,
  })
  const append = validating || resuming
  const claim = append
    ? await open(
        new URL(
          '../datasets/phase-2b-development-benchmark.active',
          import.meta.url,
        ),
        'wx',
        0o600,
      )
    : undefined
  const file = await open(artifact, append ? 'a' : 'wx', 0o600)
  async function write(row: unknown) {
    await file.appendFile(JSON.stringify(row) + '\n')
    await file.sync()
  }
  const summaries = [groq, openai].map(
    ({
      provider,
      model,
      concurrency,
      requestsPerMinute,
      tokensPerMinute,
      reasoningEffort,
      pricing,
    }) => ({
      provider,
      model,
      concurrency,
      requestsPerMinute,
      tokensPerMinute,
      reasoningEffort,
      pricing,
    }),
  )
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())
  const readyAt = { groq: 0, openai: 0 }
  let groqPaused = false
  let stopReason = 'complete'
  await write({
    kind: validating ? 'validation-started' : resuming ? 'resume' : 'metadata',
    ...preflight,
    startedAt: new Date().toISOString(),
    policyHash: policy.contentHash,
    datasetChecksum: postingChecksums.selection,
    profiles: summaries,
    attribution: 'usage-priced',
    dailyGroqStopRemaining: 1,
  })
  const outcomes = new Map<string, LabelingOutcome>()
  const labelKey = (strategy: string, version: string, id: string) =>
    `${strategy}:${version}:${id}`
  for (const row of past) {
    if (
      row.kind === 'outcome' &&
      !(
        row.outcome.code === 'CANCELLED' &&
        row.headers.length === 0 &&
        row.outcome.trace.attempts.every(
          (a: { providerLatencyMs?: number }) =>
            a.providerLatencyMs === undefined,
        )
      )
    )
      outcomes.set(
        labelKey(row.strategy, row.version, row.outcome.trace.jobId),
        row.outcome,
      )
  }
  const lastProvisional = past.findLast((r) => r.kind === 'prompt-selection')
  const latestPrompt =
    lastProvisional &&
    strategies.every((strategy) =>
      [promptVersion, v2].every((version) =>
        [...controls.map((c) => c.posting), ...promptSubset].every((p) =>
          outcomes.has(labelKey(strategy, version, p.jobId)),
        ),
      ),
    )
      ? lastProvisional
      : undefined
  async function classify(
    strategy: LiveStrategy,
    version: LabelingPromptVersion,
    posting: LabelingPosting,
    stage: string,
  ) {
    const previous = outcomes.get(labelKey(strategy, version, posting.jobId))
    if (previous) return previous
    const headers: {
      status: number
      provider: string
      limits: Record<string, string>
    }[] = []
    const run = createLiveLabelingRun({
      config: config(strategy),
      ceilingUsd: remaining,
      sharedBudget: ledger,
      promptVersion: version,
      validationFallback: strategy === 'hybrid',
      flagAllowed:
        strategy === 'hybrid' ? (p) => benchmarkRisk(p).length > 0 : undefined,
      resolvePolicy: async () => policy,
      fetch: async (url, init) => {
        const provider =
          new URL(String(url)).host === 'api.groq.com' ? 'groq' : 'openai'
        const response = await fetch(url, init)
        const limits = safeResponseHeaders(response.headers)
        headers.push({ provider, status: response.status, limits })
        if (provider === 'groq') {
          const left = Number(limits['x-ratelimit-remaining-requests'])
          if (Number.isFinite(left)) requestsRemaining = left
          if (requestsRemaining !== undefined && requestsRemaining <= 1)
            groqPaused = true
        }
        if (response.status === 429) {
          const retry = response.headers.get('retry-after')
          const delta =
            retry && /^\d+(\.\d+)?$/u.test(retry)
              ? Number(retry) * 1000
              : retry
                ? Date.parse(retry) - Date.now()
                : NaN
          readyAt[provider] =
            Date.now() + Math.max(60_000, Number.isFinite(delta) ? delta : 0)
        }
        return response
      },
    })
    const externalWaitStarted = performance.now()
    const resumeAt =
      strategy === 'openai-only'
        ? readyAt.openai
        : strategy === 'hybrid'
          ? Math.max(readyAt.groq, readyAt.openai)
          : readyAt.groq
    if (resumeAt > Date.now())
      await wait(resumeAt - Date.now(), undefined, {
        signal: controller.signal,
      })

    const externalWaitMs = Math.round(performance.now() - externalWaitStarted)
    if (
      (strategy !== 'openai-only' && groqPaused) ||
      ledger.snapshot().halted ||
      controller.signal.aborted
    )
      return
    const outcome = await run.classify({
      posting,
      policySnapshotId: policy.id,
      signal: controller.signal,
    })
    outcomes.set(labelKey(strategy, version, posting.jobId), outcome)
    await write({
      kind: 'outcome',
      stage,
      strategy,
      version,
      outcome,
      headers,
      externalWaitMs,
    })
    console.log(
      JSON.stringify({
        stage,
        strategy,
        version,
        id: posting.jobId,
        label: expectedLabel(outcome),
        groqRemainingRequests: requestsRemaining,
      }),
    )
    if (headers.some((h) => [401, 402, 403].includes(h.status))) {
      stopReason = 'authorization-or-billing'
      controller.abort()
    }
    return outcome
  }
  try {
    if (validating && frozen) {
      // First read of the held-back development validation records is after selection is frozen.
      const rows = await loadDevelopmentPostings('validation')
      const selected = rows
        .toSorted((a, b) =>
          sha256(`gatekeeper-phase2b-final-v1:${a.jobId}`).localeCompare(
            sha256(`gatekeeper-phase2b-final-v1:${b.jobId}`),
          ),
        )
        .slice(0, validationSize)
      await write({
        kind: 'validation-manifest',
        version: frozen.version,
        strategy: frozen.strategy,
        splitChecksum: postingChecksums.validation,
        seed: 'gatekeeper-phase2b-final-v1',
        jobIds: selected.map((p) => p.jobId),
      })
      for (const p of selected)
        await classify(frozen.strategy, frozen.version, p, 'validation')
    } else {
      // Each provider lane progresses independently. Run small paired prompt experiments in each lane first.
      async function lane(strategy: Single) {
        for (const v of [promptVersion, v2] as const) {
          for (const c of controls)
            await classify(strategy, v, c.posting, 'fresh-control')
          for (const p of promptSubset)
            await classify(strategy, v, p, 'prompt-subset')
        }
      }
      await Promise.all(strategies.map(lane))
      if (
        !strategies.every((strategy) =>
          [promptVersion, v2].every((version) =>
            [...controls.map((c) => c.posting), ...promptSubset].every((p) =>
              outcomes.has(labelKey(strategy, version, p.jobId)),
            ),
          ),
        )
      )
        return
      const counts = Object.fromEntries(
        [promptVersion, v2].map((v) => [
          v,
          strategies
            .flatMap((strategy) =>
              controls.map((c) => {
                const o = outcomes.get(labelKey(strategy, v, c.posting.jobId))
                return o && expectedLabel(o) === c.label ? 1 : 0
              }),
            )
            .reduce<number>((a, b) => a + b, 0),
        ]),
      )
      const failures = (v: LabelingPromptVersion) =>
        strategies
          .flatMap((strategy) =>
            [...controls.map((c) => c.posting), ...promptSubset].map((p) =>
              outcomes.get(labelKey(strategy, v, p.jobId)),
            ),
          )
          .filter((o) => o?.state === 'failed').length
      const selectedVersion: LabelingPromptVersion =
        latestPrompt?.version ??
        (counts[v2]! > counts[promptVersion]! &&
        failures(v2) <= failures(promptVersion)
          ? v2
          : promptVersion)
      if (!latestPrompt)
        await write({
          kind: 'prompt-selection',
          version: selectedVersion,
          controlLabelAgreement: counts,
          failures: {
            baseline: failures(promptVersion),
            candidate: failures(v2),
          },
        })
      async function remainingComparison(strategy: Single) {
        let liveChecks = [...outcomes.keys()].filter((k) =>
          k.startsWith('hybrid:'),
        ).length
        for (const p of comparison) {
          const o = await classify(strategy, selectedVersion, p, 'comparison')
          if (
            strategy === 'groq-only' &&
            o &&
            (expectedLabel(o) === 'NEEDS_REVIEW' ||
              o.state === 'failed' ||
              (expectedLabel(o) === 'ALLOWED' &&
                benchmarkRisk(p).length > 0)) &&
            liveChecks < 2 &&
            !groqPaused
          ) {
            const already = outcomes.has(
              labelKey('hybrid', selectedVersion, p.jobId),
            )
            if (!already) {
              await classify('hybrid', selectedVersion, p, 'live-hybrid')
              liveChecks++
            }
          }
        }
      }
      await Promise.all(strategies.map(remainingComparison))
      const available = Object.fromEntries(
        strategies.map((s) => [
          s,
          comparison.filter((p) =>
            outcomes.has(labelKey(s, selectedVersion, p.jobId)),
          ).length,
        ]),
      )
      await write({
        kind: 'comparison-complete',
        version: selectedVersion,
        available,
        groqPaused,
      })
    }
  } catch (error) {
    if (!controller.signal.aborted) throw error
  } finally {
    if (ledger.snapshot().halted) stopReason = 'budget-ceiling'
    else if (groqPaused) stopReason = 'groq-daily-quota'
    else if (controller.signal.aborted && stopReason === 'complete')
      stopReason = 'cancelled'
    await write({
      kind: validating ? 'validation-summary' : 'summary',
      ...ledger.snapshot(),
      groqRemainingRequests: requestsRemaining,
      stopReason,
      completedAt: new Date().toISOString(),
    })
    await file.close()
    if (claim) {
      await claim.close()
      await unlink(
        new URL(
          '../datasets/phase-2b-development-benchmark.active',
          import.meta.url,
        ),
      )
    }
    console.log(
      JSON.stringify({
        stopReason,
        ...ledger.snapshot(),
        groqRemainingRequests: requestsRemaining,
      }),
    )
  }
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  try {
    await main()
  } catch {
    console.error(
      'Benchmark stopped. Review the private receipt and configuration.',
    )
    process.exitCode = 1
  }
}
