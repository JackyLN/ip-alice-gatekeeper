import { setTimeout as wait } from 'node:timers/promises'
import {
  createLabelingAgent,
  createLiveLabelingRun,
  preflightBudget,
  observablePostingRisk,
  workerMockBudget,
  ProviderError,
  readLiveConfiguration,
} from '@gatekeeper/ai-harness'
import type {
  LabelingOutcome,
  LabelingPosting,
  ModelProvider,
} from '@gatekeeper/ai-harness'
import type { PolicySnapshot, WorkerExecution } from '@gatekeeper/contracts'
import type { providerAdmission } from './provider-admission.js'

export const demoQuote =
  'After probation, you must subscribe to our paid jobs directory.'
export const liveDeadlineMs = preflightBudget.deadlineMs
export const mockDeadlineMs = workerMockBudget.deadlineMs

function mockProvider(
  posting: LabelingPosting,
  policy: PolicySnapshot,
  attempt: number,
  fixtures: boolean,
): ModelProvider {
  const match = policy.sections.find(
    ({ key, rule }) =>
      key === '§6' &&
      rule.includes(demoQuote) &&
      posting.fields.description?.includes(demoQuote),
  )
  const title = fixtures ? posting.fields.title : undefined
  return {
    identity: { provider: 'mock', model: 'deterministic-v1' },
    capabilities: { structuredOutput: 'json-schema', maxOutputTokens: 1024 },
    async generate({ signal }) {
      if (title === 'Fixture: interrupted once' && attempt === 1)
        await wait(3500, undefined, { signal })
      if (title === 'Fixture: invalid output') return { text: '{' }
      if (title === 'Fixture: permanent failure')
        throw new ProviderError('PROVIDER_REJECTION')
      if (title === 'Fixture: retry once' && attempt === 1)
        throw new ProviderError('TRANSPORT_FAILURE')
      const review = title === 'Fixture: incomplete employer profile'
      return {
        text: JSON.stringify({
          job_id: posting.jobId,
          policy_version: policy.version,
          label: match ? 'VIOLATING' : review ? 'NEEDS_REVIEW' : 'ALLOWED',
          policy_sections: match
            ? [match.key]
            : review
              ? policy.outputRules.reviewOnlySections.slice(0, 1)
              : [],
          evidence:
            title === 'Fixture: fabricated evidence'
              ? ['This span does not exist.']
              : match
                ? [demoQuote]
                : [],
          rationale: match
            ? 'The synthetic posting requires a post-probation paid subscription.'
            : review
              ? 'The synthetic employer profile is incomplete.'
              : 'The deterministic mock returned allowance.',
          confidence: 1,
        }),
        usage: { inputTokens: 100, outputTokens: 30 },
      }
    },
  }
}

export async function classify(
  execution: WorkerExecution,
  posting: LabelingPosting,
  policy: PolicySnapshot,
  attempt: number,
  background: boolean,
  admission: ReturnType<typeof providerAdmission> | undefined,
): Promise<LabelingOutcome> {
  const common = {
    promptVersion: execution.prompt,
    resolvePolicy: async () => policy,
  }
  const input = { posting, policySnapshotId: policy.id }
  if (execution.mode === 'mock')
    return createLabelingAgent({
      ...common,
      provider: mockProvider(
        posting,
        policy,
        attempt,
        process.env.CLASSIFICATION_MOCK_FIXTURES === 'true',
      ),
      budget: workerMockBudget,
    }).classify(input)
  const config = readLiveConfiguration({
    LLM_STRATEGY: execution.strategy,
    LLM_ESCALATE_ON_REVIEW: String(execution.reviewEscalation),
    LLM_TECHNICAL_FALLBACK: String(execution.technicalFallback),
    OPENAI_REASONING_EFFORT: execution.openaiEffort,
    GROQ_REASONING_EFFORT: execution.groqEffort,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
  })
  if (!admission) throw new Error('Worker has no live provider admission')
  const pricing = {
    ...(config.openai && { openai: config.openai.pricing }),
    ...(config.groq && { groq: config.groq.pricing }),
  }
  return createLiveLabelingRun({
    ...common,
    config,
    ceilingUsd: 1,
    reserve: admission(
      pricing,
      background,
      config.budget.requestTimeoutMs + 5000,
    ),
    retainAttemptDecisions: false,
    validationFallback: execution.validationFallback,
    flagAllowed: execution.riskEscalation
      ? (input) => observablePostingRisk(input).length > 0
      : undefined,
  }).classify(input)
}
