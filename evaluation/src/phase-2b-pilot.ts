import { createHash, randomUUID } from 'node:crypto'
import { open, readFile, readdir } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import {
  buildPrompt,
  createInferenceBudget,
  createLiveLabelingRun,
  preflightBudget,
  promptVersion,
  readLiveConfiguration,
  tokenReservation,
} from '@gatekeeper/ai-harness'
import type { LabelingPosting, LiveStrategy } from '@gatekeeper/ai-harness'
import {
  loadDevelopmentPostings,
  postingChecksums,
  sha256,
  source,
} from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'

const approvedManifest =
  '66f3e4ab2a43606db3b6c37586acf3c1f7febdd1c66190048d494faa30aaa56d'
const ceilingUsd = 1
const strategies = ['groq-only', 'openai-only', 'hybrid'] as const

async function main() {
  if (process.argv.slice(2).join(' ') !== '--execute-approved-pilot') {
    throw new Error('Explicit pilot execution option is required')
  }
  const manifest = JSON.parse(
    await readFile(
      new URL('../datasets/phase-2b-preflight.json', import.meta.url),
      'utf8',
    ),
  )
  const { manifestId, ...manifestContent } = manifest
  if (
    manifestId !== approvedManifest ||
    manifestId !== sha256(JSON.stringify(manifestContent)) ||
    manifest.pilot.count !== 15 ||
    manifest.pilot.splitChecksum !== postingChecksums.development ||
    manifest.promptVersion !== promptVersion ||
    manifest.datasetRevision !== source.revision ||
    !Array.isArray(manifest.pilot.jobIds) ||
    new Set(manifest.pilot.jobIds).size !== 15 ||
    manifest.pilot.jobIds.length !== 15
  ) {
    throw new Error('Invalid approved pilot manifest')
  }

  const [pool, policy, envText] = await Promise.all([
    loadDevelopmentPostings('prompt-development'),
    loadDevelopmentPolicy('v1'),
    readFile(new URL('../../.env', import.meta.url), 'utf8'),
  ])
  if (policy.contentHash !== manifest.policyHash)
    throw new Error('Policy hash differs from approved pilot')
  const byId = new Map(pool.map((posting) => [posting.jobId, posting]))
  const postings = manifest.pilot.jobIds.map((id: string) => {
    const posting = byId.get(id)
    if (!posting)
      throw new Error('Pilot record absent from the checked development split')
    return posting
  }) as LabelingPosting[]
  const local = parseEnv(envText)
  const config = (strategy: LiveStrategy) =>
    readLiveConfiguration({
      ...local,
      LLM_STRATEGY: strategy,
      GROQ_REASONING_EFFORT: 'low',
      OPENAI_REASONING_EFFORT: 'low',
      GROQ_MAX_OUTPUT_TOKENS: String(preflightBudget.maxOutputTokens),
      OPENAI_MAX_OUTPUT_TOKENS: String(preflightBudget.maxOutputTokens),
      LLM_MAX_PRIMARY_ATTEMPTS: '2',
      LLM_MAX_ESCALATION_ATTEMPTS: '1',
      LLM_ESCALATE_ON_REVIEW: 'true',
      LLM_TECHNICAL_FALLBACK: 'false',
    })
  const hybrid = config('hybrid')
  if (!hybrid.groq || !hybrid.openai)
    throw new Error('Missing required pilot profiles')
  const sharedBudget = createInferenceBudget(ceilingUsd, {
    groq: hybrid.groq,
    openai: hybrid.openai,
  })
  const { groq, openai } = hybrid
  const profileSummary = ({
    provider,
    model,
    reasoningEffort,
    maxOutputTokens,
    concurrency,
    tokensPerMinute,
    requestsPerMinute,
    pricing,
  }: typeof groq) => ({
    provider,
    model,
    reasoningEffort,
    maxOutputTokens,
    concurrency,
    tokensPerMinute,
    requestsPerMinute,
    pricing,
  })
  const inputReservation = (posting: LabelingPosting) =>
    tokenReservation(
      Buffer.byteLength(JSON.stringify(buildPrompt(posting, policy))),
    )
  if (
    postings.some(
      (posting) =>
        inputReservation(posting) + preflightBudget.maxOutputTokens >
        Math.min(groq.tokensPerMinute, openai.tokensPerMinute),
    )
  ) {
    throw new Error('A pilot row exceeds configured rate reservation limits')
  }
  const artifacts = new URL('../datasets/', import.meta.url)
  if (
    (await readdir(artifacts)).some((name) =>
      /^phase-2b-pilot-[a-f0-9-]{36}\.jsonl$/u.test(name),
    )
  ) {
    throw new Error('An artifact already exists for this approval')
  }
  const claim = await open(
    new URL(`phase-2b-pilot-${approvedManifest}.claim`, artifacts),
    'wx',
    0o600,
  )
  await claim.close()
  const runId = randomUUID()
  const file = new URL(
    `../datasets/phase-2b-pilot-${runId}.jsonl`,
    import.meta.url,
  )
  const handle = await open(file, 'wx', 0o600)
  const write = async (entry: unknown) => {
    await handle.appendFile(JSON.stringify(entry) + '\n')
    await handle.sync()
  }

  const controller = new AbortController()
  useInterrupt(controller)
  const transports = new Map<LiveStrategy, object[]>()
  const runs = Object.fromEntries(
    strategies.map((strategy) => {
      const entries: object[] = []
      transports.set(strategy, entries)
      const run = createLiveLabelingRun({
        config: config(strategy),
        ceilingUsd,
        sharedBudget,
        resolvePolicy: async () => policy,
        fetch: async (url, init) => {
          const response = await fetch(url, init)
          // Only allowlisted status and endpoint identity leave the transport.
          entries.push({
            provider:
              new URL(String(url)).host === 'api.groq.com' ? 'groq' : 'openai',
            status: response.status,
          })
          return response
        },
      })
      return [strategy, run]
    }),
  ) as Record<LiveStrategy, ReturnType<typeof createLiveLabelingRun>>

  const runOne = async (
    strategy: LiveStrategy,
    posting: LabelingPosting,
    stage: string,
  ) => {
    const requests = transports.get(strategy)!
    const before = requests.length
    const outcome = await runs[strategy].classify({
      posting,
      policySnapshotId: policy.id,
      signal: controller.signal,
    })
    return {
      strategy,
      stage,
      outcome,
      http: requests.slice(before),
      inputReservation: inputReservation(posting),
    }
  }
  type RunResult = Awaited<ReturnType<typeof runOne>>
  const record = async (result: RunResult) => {
    await write({ kind: 'outcome', ...result })
    const { strategy, stage, outcome } = result
    console.log(
      JSON.stringify({
        stage,
        strategy,
        jobId: outcome.trace.jobId,
        state: outcome.state,
        ...(outcome.state === 'classified'
          ? {
              label: outcome.decision.label,
              verifiedQuotes: outcome.evidence.length,
            }
          : { code: outcome.code }),
        http: result.http,
        attempts: outcome.trace.attempts.map(
          ({
            provider,
            error,
            usage,
            providerLatencyMs,
            admissionWaitMs,
            finishReason,
          }) => ({
            provider,
            error,
            usage,
            providerLatencyMs,
            admissionWaitMs,
            finishReason,
          }),
        ),
      }),
    )
  }
  const anomaly = ({ outcome, http, inputReservation }: RunResult) =>
    outcome.trace.attempts.some(
      ({ usage, maxOutputTokens }) =>
        (usage.inputTokens ?? 0) > inputReservation ||
        (usage.outputTokens ?? 0) > maxOutputTokens ||
        (usage.reasoningTokens ?? 0) > (usage.outputTokens ?? Infinity),
    ) ||
    http.some((entry) =>
      [401, 402, 403].includes((entry as { status: number }).status),
    ) ||
    (outcome.state === 'failed' &&
      ['PROVIDER_REJECTION', 'BUDGET_EXHAUSTED', 'CANCELLED'].includes(
        outcome.code,
      ))

  const paired: RunResult[] = []
  let stopReason = 'complete'
  try {
    await write({
      kind: 'metadata',
      runId,
      manifestId,
      sourceRevision: source.revision,
      promptVersion,
      policyHash: policy.contentHash,
      ceilingUsd,
      profiles: [profileSummary(groq), profileSummary(openai)],
      execution: hybrid.budget,
      codeDigest: await sourceDigest(),
      startedAt: new Date().toISOString(),
    })
    console.log(`Pilot artifact: ${file.pathname}`)
    for (const [index, posting] of postings.entries()) {
      const pair = await Promise.all(
        (['groq-only', 'openai-only'] as const).map((strategy) =>
          runOne(
            strategy,
            posting,
            index === 0 ? 'completion-check' : 'paired',
          ),
        ),
      )
      for (const result of pair) {
        paired.push(result)
        await record(result)
      }
      if (
        index === 0 &&
        pair.some(
          ({ outcome }) =>
            outcome.state !== 'classified' ||
            !outcome.trace.attempts.some(
              ({ outcome, usage }) =>
                outcome === 'validated' && usage.status === 'reported',
            ),
        )
      ) {
        stopReason = 'initial-completion-verification-failed'
        break
      }
      if (pair.some(anomaly) || sharedBudget.snapshot().halted) {
        stopReason = 'budget-or-provider-anomaly'
        break
      }
    }
    if (stopReason === 'complete') {
      const review = paired.find(
        ({ strategy, outcome }) =>
          strategy === 'groq-only' &&
          outcome.state === 'classified' &&
          outcome.decision.label === 'NEEDS_REVIEW',
      )
      const candidate = review && byId.get(review.outcome.trace.jobId)
      if (candidate) {
        const result = await runOne('hybrid', candidate, 'hybrid-smoke')
        await record(result)
        if (anomaly(result)) stopReason = 'hybrid-budget-or-provider-anomaly'
      } else {
        console.log(
          'No validated Groq NEEDS_REVIEW outcome in the pilot. Hybrid smoke skipped.',
        )
      }
    }
  } finally {
    const snapshot = sharedBudget.snapshot()
    try {
      await write({
        kind: 'summary',
        stopReason,
        ...snapshot,
        completedAt: new Date().toISOString(),
      })
      console.log(JSON.stringify({ runId, stopReason, budget: snapshot }))
    } finally {
      await handle.close()
    }
  }
  if (stopReason !== 'complete') process.exitCode = 1
}

function useInterrupt(controller: AbortController) {
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())
}

async function sourceDigest() {
  const paths = [
    './phase-2b-pilot.js',
    './development-policy.js',
    './dataset.js',
    '../../packages/ai-harness/dist/agent.js',
    '../../packages/ai-harness/dist/openai-compatible.js',
    '../../packages/ai-harness/dist/live-config.js',
    '../../packages/ai-harness/dist/inference-budget.js',
    '../../packages/ai-harness/dist/prompt.js',
    '../../packages/ai-harness/dist/validation.js',
    '../../packages/contracts/dist/index.js',
  ]
  const hash = createHash('sha256')
  for (const path of paths)
    hash.update(path).update(await readFile(new URL(path, import.meta.url)))
  return hash.digest('hex')
}

try {
  await main()
} catch {
  console.error(
    'Pilot runner stopped before it could complete. Check the private artifact and local configuration.',
  )
  process.exitCode = 1
}
