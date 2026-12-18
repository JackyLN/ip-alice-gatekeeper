import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import {
  createInferenceBudget,
  createLiveLabelingRun,
  providerCatalog,
  readLiveConfiguration,
} from '../packages/ai-harness/dist/index.js'
import { loadDevelopmentPolicy } from '../evaluation/src/development-policy.js'
import { robustnessCases } from '../evaluation/src/phase-2b-fixtures.js'

const credentials = {
  GROQ_TOKENS_PER_MINUTE: '64000',
  OPENAI_TOKENS_PER_MINUTE: '64000',
  GROQ_API_KEY: 'fixture-groq-token',
  OPENAI_API_KEY: 'fixture-openai-token',
}
const policy = await loadDevelopmentPolicy('v1')
const posting = {
  jobId: 'synthetic-review',
  fields: { description: 'Pay $75 before being hired.' },
}
const input = { posting, policySnapshotId: policy.id }
const resolvePolicy = async () => policy
const completion = (label: 'NEEDS_REVIEW' | 'VIOLATING' = 'NEEDS_REVIEW') =>
  Response.json({
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: JSON.stringify({
            job_id: posting.jobId,
            policy_version: 'v1',
            label,
            policy_sections: label === 'VIOLATING' ? ['§1'] : [],
            evidence: label === 'VIOLATING' ? ['Pay $75'] : [],
            rationale: 'A fixture decision.',
            confidence: 0.5,
          }),
        },
      },
    ],
    usage: {
      prompt_tokens: 1000,
      completion_tokens: 200,
      completion_tokens_details: { reasoning_tokens: 150 },
    },
  })

function run(
  fetch: typeof globalThis.fetch,
  opts: Record<string, string> = {},
  ceilingUsd = 1,
) {
  const config = readLiveConfiguration({
    ...credentials,
    LLM_STRATEGY: 'hybrid',
    ...opts,
  })
  return createLiveLabelingRun({ config, resolvePolicy, fetch, ceilingUsd })
}

describe('live provider profiles with mocked HTTP', () => {
  it.each([
    [
      'groq-only',
      'groq',
      'https://api.groq.com/openai/v1/chat/completions',
      'fixture-groq-token',
    ],
    [
      'openai-only',
      'openai',
      'https://api.openai.com/v1/chat/completions',
      'fixture-openai-token',
    ],
  ])(
    'uses the correct endpoint and key for %s',
    async (strategy, name, endpoint, key) => {
      const transport = vi.fn<typeof fetch>(async () => completion())
      const result = await run(transport, { LLM_STRATEGY: strategy }).classify(
        input,
      )
      const [url, init] = transport.mock.calls[0]!
      expect(String(url)).toBe(endpoint)
      expect(new Headers(init?.headers).get('authorization')).toBe(
        `Bearer ${key}`,
      )
      expect(init?.redirect).toBe('error')
      const body = JSON.parse(init?.body as string)
      expect(body).toMatchObject({
        model: name === 'groq' ? 'openai/gpt-oss-20b' : 'gpt-6.2-sol',
        reasoning_effort: 'low',
        max_completion_tokens: 1024,
        response_format: { type: 'json_schema', json_schema: { strict: true } },
      })
      expect(body.include_reasoning).toBe(name === 'groq' ? false : undefined)
      expect(body.store).toBe(name === 'openai' ? false : undefined)
      expect(body.tools).toBeUndefined()
      expect(init?.body).not.toContain(key)
      expect(result.trace.attempts[0]).toMatchObject({
        provider: name,
        providerLatencyMs: expect.any(Number),
        admissionWaitMs: expect.any(Number),
        usage: {
          status: 'reported',
          inputTokens: 1000,
          outputTokens: 200,
          reasoningTokens: 150,
        },
        cost: { usd: expect.closeTo(name === 'groq' ? 0.000242 : 0.004, 8) },
      })
    },
  )

  it('blocks swapped endpoints and rejects shared credentials', () => {
    expect(() =>
      readLiveConfiguration({
        ...credentials,
        GROQ_BASE_URL: providerCatalog.openai.baseUrl,
      }),
    ).toThrow('GROQ_BASE_URL')
    expect(() =>
      readLiveConfiguration({
        ...credentials,
        LLM_STRATEGY: 'openai-only',
        OPENAI_BASE_URL: providerCatalog.groq.baseUrl,
      }),
    ).toThrow('OPENAI_BASE_URL')
    expect(() =>
      readLiveConfiguration({
        ...credentials,
        LLM_STRATEGY: 'hybrid',
        OPENAI_API_KEY: credentials.GROQ_API_KEY,
      }),
    ).toThrow('separate provider')
    expect(() =>
      readLiveConfiguration({
        ...credentials,
        OPENAI_MODEL: 'gpt-6.3-astra',
        LLM_STRATEGY: 'openai-only',
      }),
    ).toThrow('verified price card')
  })

  it('retains both decisions and sends identical policy and source data to escalation', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(completion())
      .mockResolvedValueOnce(completion('VIOLATING'))
    const result = await run(transport).classify(input)
    const [first, second] = transport.mock.calls.map(([, init]) =>
      JSON.parse(init?.body as string),
    )
    expect(second.messages).toEqual(first.messages)
    expect(JSON.stringify(second.messages)).not.toContain('fixture decision')
    expect(result).toMatchObject({
      state: 'classified',
      decision: { label: 'VIOLATING' },
    })
    expect(result.trace.attempts).toMatchObject([
      {
        provider: 'groq',
        retry: { reason: 'ESCALATE_REVIEW' },
        decision: { label: 'NEEDS_REVIEW' },
      },
      { provider: 'openai', decision: { label: 'VIOLATING' } },
    ])
  })

  it('preserves NEEDS_REVIEW when both models abstain', async () => {
    expect(await run(async () => completion()).classify(input)).toMatchObject({
      state: 'classified',
      decision: { label: 'NEEDS_REVIEW' },
    })
  })

  it('records exhausted transient fallback separately after the configured primary limit', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(completion())
    const result = await run(transport, {
      LLM_TECHNICAL_FALLBACK: 'true',
    }).classify(input)
    expect(result.trace.attempts).toMatchObject([
      {
        provider: 'groq',
        error: 'TRANSPORT_FAILURE',
        retry: { reason: 'TRANSPORT_FAILURE' },
      },
      {
        provider: 'groq',
        error: 'TRANSPORT_FAILURE',
        retry: { reason: 'TECHNICAL_FALLBACK' },
      },
      { provider: 'openai', outcome: 'validated' },
    ])
  })

  it('does not route on authentication or exhausted quota', async () => {
    const transport = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          error: {
            type: 'insufficient_quota',
            message: 'sensitive diagnostic',
          },
        },
        { status: 429 },
      ),
    )
    const result = await run(transport, {
      LLM_TECHNICAL_FALLBACK: 'true',
    }).classify(input)
    expect(result).toMatchObject({
      state: 'failed',
      code: 'PROVIDER_REJECTION',
    })
    expect(JSON.stringify(result)).not.toContain('sensitive diagnostic')
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('supports bounded transport retry after an ordinary OpenAI 429', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: 'rate_limit_exceeded' } },
          { status: 429, headers: { 'Retry-After': '0.01' } },
        ),
      )
      .mockResolvedValueOnce(completion())
    const result = await run(transport, {
      LLM_STRATEGY: 'openai-only',
    }).classify(input)
    expect(result).toMatchObject({ state: 'classified' })
    expect(result.trace.attempts[0]).toMatchObject({
      error: 'PROVIDER_RATE_LIMIT',
    })
  })
})

const limit = {
  pricing: providerCatalog.openai.pricing,
  concurrency: 1,
  requestsPerMinute: 8,
  tokensPerMinute: 8000,
}
const reservation = (
  provider: string,
  signal = new AbortController().signal,
) => ({ provider, inputTokenEstimate: 3000, maxOutputTokens: 500, signal })

describe('shared experiment budget', () => {
  it('atomically reserves across concurrent requests and retains unknown usage', async () => {
    const budget = createInferenceBudget(0.015, { openai: limit, groq: limit })
    const [first, second] = await Promise.allSettled([
      budget.reserve(reservation('openai')),
      budget.reserve(reservation('groq')),
    ])
    expect(first.status).toBe('fulfilled')
    expect(second).toMatchObject({
      status: 'rejected',
      reason: { code: 'BUDGET_EXHAUSTED' },
    })
    if (first.status === 'fulfilled') first.value()
    expect(budget.snapshot()).toMatchObject({
      halted: true,
      accountedUsd: 0.011,
      providers: {
        openai: { unknownUsageReservedUsd: 0.011, missingUsageRequests: 1 },
      },
    })
  })

  it('reconciles token usage without adding reasoning twice and releases concurrency', async () => {
    const budget = createInferenceBudget(1, { openai: limit })
    const first = await budget.reserve(reservation('openai'))
    const waiting = budget.reserve(reservation('openai'))
    first({ inputTokens: 1000, outputTokens: 200, reasoningTokens: 150 })
    const second = await waiting
    second({ inputTokens: 500, outputTokens: 100 })
    expect(budget.snapshot()).toMatchObject({
      accountedUsd: 0.006,
      providers: { openai: { requests: 2, missingUsageRequests: 0 } },
    })
  })

  it('stops waiting for a provider rate slot when cancelled', async () => {
    const budget = createInferenceBudget(1, {
      openai: { ...limit, requestsPerMinute: 1 },
    })
    const first = await budget.reserve(reservation('openai'))
    first()
    const controller = new AbortController()
    const second = budget.reserve(reservation('openai', controller.signal))
    controller.abort()
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
  })
})

it('keeps robustness fixture labels outside posting fields', async () => {
  expect(robustnessCases).toHaveLength(9)
  for (const { posting: fixture } of robustnessCases) {
    expect(fixture.jobId).toMatch(/^synthetic-/u)
    expect(fixture.fields).not.toHaveProperty('fraudulent')
    expect(fixture).not.toHaveProperty('expected')
  }
  const example = await readFile(
    new URL('../.env.example', import.meta.url),
    'utf8',
  )
  expect(example).toMatch(/^GROQ_API_KEY=$/m)
  expect(example).toMatch(/^OPENAI_API_KEY=$/m)
})

it('halts at the shared ceiling before another transport call across strategies', async () => {
  const transport = vi.fn<typeof fetch>(async () => completion('VIOLATING'))
  const sharedBudget = createInferenceBudget(0.025, {
    groq: { ...limit, pricing: providerCatalog.groq.pricing },
    openai: { ...limit, tokensPerMinute: 64_000 },
  })
  const createRun = (strategy: string) =>
    createLiveLabelingRun({
      config: readLiveConfiguration({ ...credentials, LLM_STRATEGY: strategy }),
      ceilingUsd: 0.025,
      sharedBudget,
      fetch: transport,
      resolvePolicy,
    })
  const baseline = createRun('openai-only')
  const routed = createRun('hybrid')
  expect(await baseline.classify(input)).toMatchObject({ state: 'classified' })
  expect(await baseline.classify(input)).toMatchObject({ state: 'classified' })
  expect(await baseline.classify(input)).toMatchObject({
    state: 'failed',
    code: 'BUDGET_EXHAUSTED',
  })
  expect(await routed.classify(input)).toMatchObject({
    state: 'failed',
    code: 'BUDGET_EXHAUSTED',
  })
  expect(transport).toHaveBeenCalledTimes(2)
  expect(sharedBudget.snapshot().halted).toBe(true)
})

it('does not dispatch an escalation for a validated non-review primary result', async () => {
  const transport = vi.fn<typeof fetch>(async () => completion('VIOLATING'))
  const result = await run(transport).classify(input)
  expect(result).toMatchObject({
    state: 'classified',
    decision: { label: 'VIOLATING' },
  })
  expect(transport).toHaveBeenCalledTimes(1)
})

it('uses reported prompt tokens for later rate admission while retaining output headroom', async () => {
  const budget = createInferenceBudget(1, {
    openai: { ...limit, tokensPerMinute: 6000 },
  })
  const first = await budget.reserve(reservation('openai'))
  first({ inputTokens: 1000, outputTokens: 200, reasoningTokens: 50 })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 250)
  try {
    const second = await budget.reserve(
      reservation('openai', controller.signal),
    )
    second({ inputTokens: 1000, outputTokens: 200 })
  } finally {
    clearTimeout(timer)
  }
  expect(budget.snapshot()).toMatchObject({
    accountedUsd: 0.008,
    providers: { openai: { requests: 2 } },
  })
})

it('keeps the approved baseline request and uses an opt-in diagnostic prompt version', async () => {
  const { buildPrompt, diagnosticPromptVersion, promptVersion } =
    await import('../packages/ai-harness/dist/index.js')
  const baseline = buildPrompt(posting, policy)
  const candidate = buildPrompt(posting, policy, diagnosticPromptVersion)
  expect(baseline).toEqual(buildPrompt(posting, policy, promptVersion))
  expect(candidate.messages[1]).toEqual(baseline.messages[1])
  expect(candidate.outputSchema).toEqual(baseline.outputSchema)
  expect(candidate.messages[0]?.content).toContain('unknown. Use NEEDS_REVIEW')
  expect(candidate.messages[0]?.content).toContain('literal HTML entities')
})

it('keeps policy expectations and evidence cues separate from diagnostic prompts', async () => {
  const { diagnosticCases } =
    await import('../evaluation/src/policy-diagnostic-cases.js')
  expect(diagnosticCases).toHaveLength(30)
  expect(
    new Set(diagnosticCases.map(({ posting }) => posting.jobId)).size,
  ).toBe(30)
  for (const {
    posting: sample,
    label,
    sections,
    evidenceGroups,
  } of diagnosticCases) {
    expect(sample).not.toHaveProperty('label')
    expect(sample).not.toHaveProperty('sections')
    const source = Object.values(sample.fields)
    for (const section of sections)
      expect(policy.sections.map(({ key }) => key)).toContain(section)
    for (const group of evidenceGroups)
      for (const fragment of group)
        expect(source.some((text) => text.includes(fragment))).toBe(true)
    if (label === 'VIOLATING') expect(evidenceGroups.length).toBeGreaterThan(0)
  }
})

it('does not let a full Groq rate window delay the independent OpenAI lane', async () => {
  const budget = createInferenceBudget(1, {
    groq: {
      ...limit,
      pricing: providerCatalog.groq.pricing,
      requestsPerMinute: 1,
    },
    openai: { ...limit, concurrency: 2 },
  })
  const release = await budget.reserve(reservation('groq'))
  release({ inputTokens: 1000, outputTokens: 100 })
  const controller = new AbortController()
  const waiting = budget.reserve(reservation('groq', controller.signal))
  const cancelled = expect(waiting).rejects.toMatchObject({
    name: 'AbortError',
  })
  const [a, b] = await Promise.all([
    budget.reserve(reservation('openai')),
    budget.reserve(reservation('openai')),
  ])
  a({ inputTokens: 1000, outputTokens: 100 })
  b({ inputTokens: 1000, outputTokens: 100 })
  controller.abort()
  await cancelled
  expect(budget.snapshot().providers.openai?.requests).toBe(2)
})

it.each(['risk', 'validation'] as const)(
  'checks a live-profile hybrid %s route with sanitized mocked transport',
  async (route) => {
    let calls = 0
    const response =
      route === 'validation'
        ? Response.json({
            choices: [{ finish_reason: 'stop', message: { content: '{}' } }],
          })
        : Response.json({
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    job_id: posting.jobId,
                    policy_version: 'v1',
                    label: 'ALLOWED',
                    policy_sections: [],
                    evidence: [],
                    rationale: 'Fixture.',
                    confidence: 0.5,
                  }),
                },
              },
            ],
          })
    const transport = vi.fn<typeof fetch>(async () =>
      ++calls === 1 ? response : completion(),
    )
    const result = await createLiveLabelingRun({
      config: readLiveConfiguration({
        ...credentials,
        LLM_STRATEGY: 'hybrid',
        LLM_MAX_PRIMARY_ATTEMPTS: '1',
      }),
      ceilingUsd: 1,
      resolvePolicy,
      fetch: transport,
      validationFallback: route === 'validation',
      flagAllowed: () => route === 'risk',
    }).classify(input)
    expect(result.trace.attempts).toMatchObject([
      {
        provider: 'groq',
        retry: {
          reason: route === 'risk' ? 'ESCALATE_RISK' : 'ESCALATE_VALIDATION',
        },
      },
      { provider: 'openai', outcome: 'validated' },
    ])
  },
)
