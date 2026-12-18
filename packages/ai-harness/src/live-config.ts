import type {
  ExecutionBudget,
  LabelingAgentOptions,
  PolicyResolver,
} from './agent.js'
import { createLabelingAgent } from './agent.js'
import { createInferenceBudget } from './inference-budget.js'
import type { ProviderRunLimits } from './inference-budget.js'
import { createOpenAICompatibleProvider } from './openai-compatible.js'
import type { LabelingPosting, LabelingPromptVersion } from './prompt.js'

export const providerCatalog = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
    pricing: {
      inputUsdPerMillion: 0.17,
      outputUsdPerMillion: 0.36,
      asOf: '2026-12-18',
      source: 'https://console.groq.com/docs/model/openai/gpt-oss-20b',
    },
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6.2-sol',
    pricing: {
      inputUsdPerMillion: 2,
      outputUsdPerMillion: 10,
      asOf: '2026-12-18',
      source: 'https://developers.openai.com/api/docs/models/gpt-6.2-sol',
    },
  },
} as const

type ProviderName = keyof typeof providerCatalog
export type LiveStrategy = 'groq-only' | 'openai-only' | 'hybrid'
type Effort = 'low' | 'medium' | 'high'
type Environment = Readonly<Record<string, string | undefined>>

interface ProviderConfig extends ProviderRunLimits {
  provider: ProviderName
  baseUrl: string
  model: string
  apiKey: string
  reasoningEffort: Effort
  maxOutputTokens: number
}

export const preflightBudget = {
  maxPrimaryAttempts: 2,
  maxEscalationAttempts: 1,
  deadlineMs: 120_000,
  requestTimeoutMs: 30_000,
  maxOutputTokens: 1024,
  maxInputBytes: 12_000,
  retryBaseMs: 300,
  retryMaxMs: 2000,
} as const

export const tokenReservation = (inputBytes: number) => inputBytes + 512

function integer(env: Environment, key: string, fallback: number, max: number) {
  const value = Number(env[key] ?? fallback)
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new Error(`Invalid ${key}`)
  return value
}

function boolean(env: Environment, key: string, fallback: boolean) {
  const value = env[key] ?? String(fallback)
  if (value !== 'true' && value !== 'false') throw new Error(`Invalid ${key}`)
  return value === 'true'
}

function readProvider(env: Environment, name: ProviderName): ProviderConfig {
  const prefix = name.toUpperCase()
  const expected = providerCatalog[name]
  const apiKey = env[`${prefix}_API_KEY`]?.trim()
  const baseUrl = (env[`${prefix}_BASE_URL`] ?? expected.baseUrl).replace(
    /\/+$/u,
    '',
  )
  const model = env[`${prefix}_MODEL`] ?? expected.model
  const effort = env[`${prefix}_REASONING_EFFORT`] ?? 'low'
  if (!apiKey || /\s/u.test(apiKey))
    throw new Error(`Set ${prefix}_API_KEY in the local environment`)
  if (baseUrl !== expected.baseUrl)
    throw new Error(`Invalid ${prefix}_BASE_URL for the selected provider`)
  if (model !== expected.model)
    throw new Error(`Unsupported ${prefix}_MODEL for the verified price card`)
  if (effort !== 'low' && effort !== 'medium' && effort !== 'high')
    throw new Error(`Invalid ${prefix}_REASONING_EFFORT`)
  return {
    ...expected,
    provider: name,
    baseUrl,
    model,
    apiKey,
    reasoningEffort: effort,
    maxOutputTokens: integer(
      env,
      `${prefix}_MAX_OUTPUT_TOKENS`,
      preflightBudget.maxOutputTokens,
      65536,
    ),
    concurrency: integer(env, `${prefix}_CONCURRENCY`, 1, 20),
    requestsPerMinute: integer(
      env,
      `${prefix}_REQUESTS_PER_MINUTE`,
      8,
      1_000_000,
    ),
    tokensPerMinute: integer(
      env,
      `${prefix}_TOKENS_PER_MINUTE`,
      8000,
      100_000_000,
    ),
  }
}

export function readLiveConfiguration(env: Environment = process.env) {
  const strategy = env.LLM_STRATEGY ?? 'groq-only'
  if (
    strategy !== 'groq-only' &&
    strategy !== 'openai-only' &&
    strategy !== 'hybrid'
  )
    throw new Error('Invalid LLM_STRATEGY')
  const groq =
    strategy === 'openai-only' ? undefined : readProvider(env, 'groq')
  const openai =
    strategy === 'groq-only' ? undefined : readProvider(env, 'openai')
  if (groq && openai && groq.apiKey === openai.apiKey)
    throw new Error('Configure separate provider credentials')
  const maxPrimaryAttempts = integer(
    env,
    'LLM_MAX_PRIMARY_ATTEMPTS',
    preflightBudget.maxPrimaryAttempts,
    10,
  )
  const maxEscalationAttempts = integer(
    env,
    'LLM_MAX_ESCALATION_ATTEMPTS',
    preflightBudget.maxEscalationAttempts,
    10,
  )
  const budget: ExecutionBudget = {
    ...preflightBudget,
    maxPrimaryAttempts,
    maxEscalationAttempts,
    maxAttempts:
      maxPrimaryAttempts + (strategy === 'hybrid' ? maxEscalationAttempts : 0),
    maxInputBytes: integer(
      env,
      'LLM_MAX_INPUT_BYTES',
      preflightBudget.maxInputBytes,
      1_000_000,
    ),
    deadlineMs: integer(
      env,
      'LLM_DEADLINE_MS',
      preflightBudget.deadlineMs,
      600_000,
    ),
    requestTimeoutMs: integer(
      env,
      'LLM_REQUEST_TIMEOUT_MS',
      preflightBudget.requestTimeoutMs,
      600_000,
    ),
    maxOutputTokens: Math.max(
      groq?.maxOutputTokens ?? 0,
      openai?.maxOutputTokens ?? 0,
    ),
  }
  return {
    strategy,
    groq,
    openai,
    budget,
    escalateOnReview:
      strategy === 'hybrid' && boolean(env, 'LLM_ESCALATE_ON_REVIEW', true),
    technicalFallback:
      strategy === 'hybrid' && boolean(env, 'LLM_TECHNICAL_FALLBACK', false),
  }
}

export function createLiveLabelingRun(options: {
  config: ReturnType<typeof readLiveConfiguration>
  ceilingUsd: number
  promptVersion?: LabelingPromptVersion
  validationFallback?: boolean
  flagAllowed?: (posting: LabelingPosting) => boolean
  resolvePolicy: PolicyResolver
  fetch?: typeof globalThis.fetch
  sharedBudget?: ReturnType<typeof createInferenceBudget>
  reserve?: LabelingAgentOptions['reserve']
  retainAttemptDecisions?: boolean
}) {
  const { config, ceilingUsd, resolvePolicy, fetch } = options
  const build = (providerConfig: ProviderConfig) => {
    const expected = providerCatalog[providerConfig.provider]
    if (
      providerConfig.baseUrl !== expected.baseUrl ||
      providerConfig.model !== expected.model ||
      providerConfig.pricing.inputUsdPerMillion !==
        expected.pricing.inputUsdPerMillion ||
      providerConfig.pricing.outputUsdPerMillion !==
        expected.pricing.outputUsdPerMillion
    ) {
      throw new Error(
        'Provider endpoint or model differs from the verified profile',
      )
    }
    return createOpenAICompatibleProvider({
      ...providerConfig,
      fetch,
      structuredOutput: 'json-schema',
      outputTokenParameter: 'max_completion_tokens',
      includeReasoning: providerConfig.provider === 'groq' ? false : undefined,
      errorProfile: providerConfig.provider,
      maxInputTokens: tokenReservation(config.budget.maxInputBytes),
    })
  }
  const groq = config.groq && build(config.groq)
  const openai = config.openai && build(config.openai)
  const primary = config.strategy === 'openai-only' ? openai : groq
  if (!primary || (config.strategy === 'hybrid' && !openai))
    throw new Error('Missing inference provider configuration')
  const budget =
    options.sharedBudget ??
    createInferenceBudget(ceilingUsd, {
      ...(config.groq && { groq: config.groq }),
      ...(config.openai && { openai: config.openai }),
    })
  const agent = createLabelingAgent({
    provider: primary,
    promptVersion: options.promptVersion,
    budget: config.budget,
    resolvePolicy,
    reserve: options.reserve ?? budget.reserve,
    estimateInputTokens: (prompt, provider) => {
      // The harness supplies the serialized prompt in the estimator.
      if (!provider.capabilities.maxInputTokens)
        throw new Error('Missing input-token reservation cap')
      return tokenReservation(Buffer.byteLength(JSON.stringify(prompt)))
    },
    retainAttemptDecisions: options.retainAttemptDecisions ?? true,
    escalation:
      config.strategy === 'hybrid' && openai
        ? {
            provider: openai,
            onReview: config.escalateOnReview,
            onTechnicalFailure: config.technicalFallback,
            onValidationFailure: options.validationFallback,
            flagAllowed: options.flagAllowed,
          }
        : undefined,
  })
  return { ...agent, budget: budget.snapshot }
}
