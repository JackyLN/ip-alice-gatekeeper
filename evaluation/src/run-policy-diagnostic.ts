import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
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
import type { LabelingPosting, LiveStrategy } from '@gatekeeper/ai-harness'
import { loadDevelopmentPolicy } from './development-policy.js'
import { loadDevelopmentPostings } from './dataset.js'
import { diagnosticCases } from './policy-diagnostic-cases.js'

const ceilingUsd = 1
const headersToKeep = [
  'x-ratelimit-limit-requests',
  'x-ratelimit-limit-tokens',
  'x-ratelimit-remaining-requests',
  'x-ratelimit-remaining-tokens',
  'x-ratelimit-reset-requests',
  'x-ratelimit-reset-tokens',
  'retry-after',
]
function classifyQuote(quote: string, fields: LabelingPosting['fields']) {
  const text = Object.values(fields)
  const cleanWhitespace = (s: string) => s.replace(/\s+/gu, ' ').trim()
  const decode = (s: string) =>
    s.replace(
      /&(?:amp|quot|lt|gt|nbsp|#39);/gu,
      (entity) =>
        ({
          '&amp;': '&',
          '&quot;': '"',
          '&lt;': '<',
          '&gt;': '>',
          '&nbsp;': ' ',
          '&#39;': "'",
        })[entity]!,
    )
  const punctuation = (s: string) =>
    s.replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"').replace(/[–—]/gu, '-')
  if (!quote.trim()) return 'empty'
  if (text.some((s) => s.includes(quote))) return 'exact'
  if (text.some((s) => cleanWhitespace(s).includes(cleanWhitespace(quote))))
    return 'whitespace'
  if (
    text.some((s) =>
      cleanWhitespace(decode(s)).includes(cleanWhitespace(decode(quote))),
    )
  )
    return 'html-entity-or-whitespace'
  if (
    text.some((s) =>
      punctuation(cleanWhitespace(decode(s))).includes(
        punctuation(cleanWhitespace(decode(quote))),
      ),
    )
  )
    return 'punctuation-or-normalization'
  return 'unmatched'
}

async function main() {
  const followup = process.argv[2] === '--compare-approved-candidate'
  if (
    (!followup && process.argv[2] !== '--execute-approved-diagnostic') ||
    process.argv.length !== 3
  )
    throw Error('Missing explicit diagnostic execution option')
  const baselineFile = new URL(
    '../datasets/phase-2b-policy-diagnostic.jsonl',
    import.meta.url,
  )
  const cases = followup
    ? diagnosticCases.filter(({ posting }) =>
        ['02', '04', '07', '10', '12', '18', '28', '29'].some(
          (id) => posting.jobId === `diagnostic-${id}`,
        ),
      )
    : diagnosticCases
  let alreadyAccountedUsd = 0
  if (followup) {
    const baseline = (await readFile(baselineFile, 'utf8'))
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line))
    const receipt = baseline.at(-1)
    if (
      receipt?.kind !== 'summary' ||
      receipt.stopReason !== 'complete' ||
      baseline.filter((r) => r.kind === 'outcome').length !== 60 ||
      typeof receipt.accountedUsd !== 'number' ||
      receipt.accountedUsd < 0 ||
      receipt.accountedUsd >= 1
    )
      throw Error('Baseline run must be complete before prompt comparison')
    alreadyAccountedUsd = receipt.accountedUsd
  }
  const selectedVersion = followup ? diagnosticPromptVersion : promptVersion
  const remainingUsd = ceilingUsd - alreadyAccountedUsd
  const env = parseEnv(
    await readFile(new URL('../../.env', import.meta.url), 'utf8'),
  )
  function config(strategy: LiveStrategy) {
    return readLiveConfiguration({
      ...env,
      LLM_STRATEGY: strategy,
      GROQ_REASONING_EFFORT: 'low',
      OPENAI_REASONING_EFFORT: 'low',
      GROQ_MAX_OUTPUT_TOKENS: '1024',
      OPENAI_MAX_OUTPUT_TOKENS: '1024',
      LLM_MAX_PRIMARY_ATTEMPTS: '1',
      LLM_MAX_ESCALATION_ATTEMPTS: '1',
      LLM_TECHNICAL_FALLBACK: 'false',
    })
  }
  const preset = config('hybrid')
  const { groq, openai } = preset
  if (!groq || !openai) throw Error('Provider configuration missing')
  const [policy, pool] = await Promise.all([
    loadDevelopmentPolicy('v1'),
    loadDevelopmentPostings('prompt-development'),
  ])
  const replay = pool.find(({ jobId }) => jobId === '9051')
  if (
    !replay ||
    policy.contentHash !==
      'c349dfa04ff925730479fd0db1cde97b3dfa97d1e83e61ddbfebb8e980b91017' ||
    promptVersion !== 'recruitment-labeling-1'
  )
    throw Error('Diagnostic does not match the pilot baseline')
  const budget = createInferenceBudget(remainingUsd, { groq, openai })
  const inputEstimate = (posting: LabelingPosting) =>
    tokenReservation(
      Buffer.byteLength(
        JSON.stringify(buildPrompt(posting, policy, selectedVersion)),
      ),
    )
  const entries = cases.map(({ posting }) => inputEstimate(posting))
  const ceilingReservation = (
    { pricing, maxOutputTokens }: typeof groq,
    input: number,
  ) =>
    (input * pricing.inputUsdPerMillion +
      maxOutputTokens * pricing.outputUsdPerMillion) /
    1e6
  const maximumReservedUsd = entries.reduce(
    (sum, input) =>
      sum + ceilingReservation(groq, input) + ceilingReservation(openai, input),
    followup ? 0 : ceilingReservation(groq, inputEstimate(replay)),
  )
  if (
    maximumReservedUsd >= remainingUsd ||
    entries.some(
      (n) => n + 1024 > Math.min(groq.tokensPerMinute, openai.tokensPerMinute),
    )
  )
    throw Error('Diagnostic reservation exceeds authorized plan')

  const output = followup
    ? new URL(
        '../datasets/phase-2b-policy-diagnostic-v2.jsonl',
        import.meta.url,
      )
    : baselineFile
  const file = await open(output, 'wx', 0o600)
  const write = async (entry: unknown) => {
    await file.appendFile(JSON.stringify(entry) + '\n')
    await file.sync()
  }
  const controller = new AbortController()
  process.once('SIGTERM', () => controller.abort())
  process.once('SIGINT', () => controller.abort())
  const profiles = [groq, openai].map(
    ({
      provider,
      model,
      reasoningEffort,
      concurrency,
      requestsPerMinute,
      tokensPerMinute,
      maxOutputTokens,
      pricing,
    }) => ({
      provider,
      model,
      reasoningEffort,
      concurrency,
      requestsPerMinute,
      tokensPerMinute,
      maxOutputTokens,
      pricing,
    }),
  )
  const metadata = createHash('sha256')
    .update(JSON.stringify(cases))
    .digest('hex')
  await write({
    kind: 'metadata',
    suiteDigest: metadata,
    promptVersion: selectedVersion,
    alreadyAccountedUsd,
    policyHash: policy.contentHash,
    startedAt: new Date().toISOString(),
    profiles,
    ceilingUsd,
    maximumReservedUsd,
    budget: preset.budget,
  })
  let stopReason = 'complete'
  const origins = ['groq-only', 'openai-only'] as const

  async function execute(
    strategy: (typeof origins)[number],
    posting: LabelingPosting,
    continuation: boolean,
  ) {
    let headers: Record<string, string> = {}
    let status: number | undefined
    let quoteDiagnostics: string[] | undefined
    const run = createLiveLabelingRun({
      config: config(strategy),
      ceilingUsd: remainingUsd,
      promptVersion: selectedVersion,
      sharedBudget: budget,
      resolvePolicy: async () => policy,
      fetch: async (url, options) => {
        const response = await fetch(url, options)
        status = response.status
        headers = Object.fromEntries(
          headersToKeep.flatMap((key) => {
            const value = response.headers.get(key)
            return value && value.length < 64 && /^[0-9.dhms]+$/u.test(value)
              ? [[key, value]]
              : []
          }),
        )
        if (continuation && response.ok) {
          const body = await response
            .clone()
            .json()
            .catch(() => undefined)
          try {
            const content = JSON.parse(body?.choices?.[0]?.message?.content)
            if (Array.isArray(content.evidence))
              quoteDiagnostics = content.evidence
                .filter(
                  (quote: unknown): quote is string =>
                    typeof quote === 'string',
                )
                .map((quote: string) => classifyQuote(quote, posting.fields))
          } catch {
            quoteDiagnostics = ['unparseable']
          }
        }
        return response
      },
    })
    const start = performance.now()
    const outcome = await run.classify({
      posting,
      policySnapshotId: policy.id,
      signal: controller.signal,
    })
    const classifiedAt = performance.now()
    const stages = {
      wallMs: Math.round(classifiedAt - start),
      otherMs: Math.max(
        0,
        Math.round(classifiedAt - start) -
          outcome.trace.attempts.reduce(
            (ms, attempt) => ms + attempt.latencyMs,
            0,
          ),
      ),
    }
    await write({
      kind: continuation ? 'evidence-replay' : 'outcome',
      strategy,
      status,
      headers,
      quoteDiagnostics,
      stages,
      outcome,
    })
    return {
      strategy,
      status,
      outcome,
      anomaly: outcome.trace.attempts.some(
        ({ usage }) =>
          (usage.inputTokens ?? 0) > inputEstimate(posting) ||
          (usage.outputTokens ?? 0) > 1024,
      ),
    }
  }
  try {
    const runSuite = async (strategy: (typeof origins)[number]) => {
      for (const { posting } of cases) {
        if (controller.signal.aborted || budget.snapshot().halted) break
        const result = await execute(strategy, posting, false)
        console.log(
          JSON.stringify({
            id: posting.jobId,
            strategy,
            status: result.status,
            state: result.outcome.state,
            label:
              result.outcome.state === 'classified'
                ? result.outcome.decision.label
                : undefined,
          }),
        )
        if (result.anomaly || [401, 402, 403].includes(result.status ?? 0)) {
          stopReason = 'provider-or-usage-anomaly'
          controller.abort()
          break
        }
      }
    }
    await Promise.all(origins.map(runSuite))
    if (!followup && !controller.signal.aborted && !budget.snapshot().halted)
      await execute('groq-only', replay, true)
    if (budget.snapshot().halted) stopReason = 'budget-ceiling'
    else if (controller.signal.aborted && stopReason === 'complete')
      stopReason = 'cancelled'
  } catch {
    stopReason = 'runner-error'
    process.exitCode = 1
  } finally {
    await write({
      kind: 'summary',
      stopReason,
      completedAt: new Date().toISOString(),
      ...budget.snapshot(),
    })
    await file.close()
  }
  console.log(JSON.stringify({ stopReason, ...budget.snapshot() }))
}
try {
  await main()
} catch {
  console.error(
    'Diagnostic stopped. Verify local configuration and any existing private artifact.',
  )
  process.exitCode = 1
}
